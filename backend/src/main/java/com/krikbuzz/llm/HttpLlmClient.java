package com.krikbuzz.llm;

import com.krikbuzz.llm.LlmException.Reason;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Talks to any provider that offers OpenAI's "chat completions" endpoint. */
@Component
public class HttpLlmClient implements LlmClient {

    private static final Duration DEFAULT_RETRY_AFTER = Duration.ofSeconds(60);

    private final HttpClient http = HttpClient.newHttpClient();
    private final JsonMapper json;

    public HttpLlmClient(JsonMapper json) {
        this.json = json;
    }

    @Override
    public LlmReply send(LlmSettings settings, LlmRequest request, Duration timeout) throws LlmException {
        HttpRequest httpRequest = httpRequest(settings, request);

        // The timeout of HttpRequest ends when the headers arrive. This one also covers the body.
        CompletableFuture<HttpResponse<String>> call = http.sendAsync(httpRequest, BodyHandlers.ofString());
        try {
            return read(call.get(timeout.toMillis(), TimeUnit.MILLISECONDS));
        } catch (TimeoutException e) {
            throw new LlmException(Reason.TIMEOUT);
        } catch (ExecutionException e) {
            throw new LlmException(Reason.NO_CONNECTION);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new LlmException(Reason.TIMEOUT);
        } finally {
            call.cancel(true); // Closes the request if it is still running.
        }
    }

    private HttpRequest httpRequest(LlmSettings settings, LlmRequest request) throws LlmException {
        try {
            return HttpRequest.newBuilder(URI.create(settings.baseUrl() + "/chat/completions"))
                    .header("Authorization", "Bearer " + settings.apiKey())
                    .header("Content-Type", "application/json")
                    .POST(BodyPublishers.ofString(json.writeValueAsString(body(settings, request))))
                    .build();
        } catch (IllegalArgumentException e) {
            // A mistake in the settings. The text of this exception can contain the key, so it is dropped.
            throw new LlmException(Reason.REFUSED);
        }
    }

    private Map<String, Object> body(LlmSettings settings, LlmRequest request) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", settings.model());
        body.put("messages", List.of(
                Map.of("role", "system", "content", request.system()),
                Map.of("role", "user", "content", request.user())));
        body.put("max_completion_tokens", request.maxTokens());
        body.put("temperature", request.temperature());
        if (request.json()) {
            body.put("response_format", Map.of("type", "json_object"));
        }
        if (!settings.reasoningEffort().isEmpty()) {
            body.put("reasoning_effort", settings.reasoningEffort());
        }
        return body;
    }

    private LlmReply read(HttpResponse<String> response) throws LlmException {
        int status = response.statusCode();
        if (status == 429) {
            throw new LlmException(Reason.RATE_LIMITED, retryAfter(response));
        }
        if (status >= 500) {
            throw new LlmException(Reason.SERVER_ERROR);
        }
        if (status != 200) {
            throw new LlmException(Reason.REFUSED); // For example a wrong key or an unknown model.
        }
        try {
            JsonNode answer = json.readTree(response.body());
            JsonNode text = answer.path("choices").path(0).path("message").path("content");
            if (!text.isString() || text.stringValue().isBlank()) {
                throw new LlmException(Reason.BAD_REPLY);
            }
            JsonNode usage = answer.path("usage");
            return new LlmReply(text.stringValue(),
                    usage.path("prompt_tokens").asInt(0), usage.path("completion_tokens").asInt(0));
        } catch (JacksonException e) {
            throw new LlmException(Reason.BAD_REPLY);
        }
    }

    /** The header may also be a date, or be missing. Then wait a minute. */
    private Duration retryAfter(HttpResponse<String> response) {
        String seconds = response.headers().firstValue("Retry-After").orElse("");
        return seconds.matches("\\d{1,6}") ? Duration.ofSeconds(Long.parseLong(seconds)) : DEFAULT_RETRY_AFTER;
    }
}
