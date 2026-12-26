package com.krikbuzz.llm;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.krikbuzz.llm.LlmException.Reason;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Runs against a small web server on this computer that plays the provider. */
class HttpLlmClientTest {

    private static final JsonMapper JSON = new JsonMapper();
    private static final LlmRequest REQUEST = new LlmRequest("be fair", "{\"message\":\"hi\"}", 50, 0.5, true);
    private static final String GOOD = """
            {"choices":[{"message":{"content":"yes"}}],"usage":{"prompt_tokens":7,"completion_tokens":2}}""";

    private HttpServer server;
    private String url;
    private final HttpLlmClient client = new HttpLlmClient(JSON);
    private volatile JsonNode receivedBody;
    private volatile String receivedKey;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        server.start();
        url = "http://localhost:" + server.getAddress().getPort() + "/v1";
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(int status, String body, String... header) {
        server.createContext("/v1/chat/completions", exchange -> {
            receivedKey = exchange.getRequestHeaders().getFirst("Authorization");
            receivedBody = JSON.readTree(exchange.getRequestBody());
            if (header.length == 2) {
                exchange.getResponseHeaders().add(header[0], header[1]);
            }
            write(exchange, status, body);
        });
    }

    private static void write(HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }

    private LlmReply send(String reasoningEffort) throws LlmException {
        return client.send(new LlmSettings(url, "the-key", "the-model", reasoningEffort, 1, 0, 1), REQUEST,
                Duration.ofMillis(800));
    }

    private void expect(Reason reason) {
        assertThatThrownBy(() -> send("")).isInstanceOfSatisfying(LlmException.class,
                e -> assertThat(e.getReason()).isEqualTo(reason));
    }

    @Test
    void sendsAnOpenAiRequestAndReadsTheAnswer() throws LlmException {
        answer(200, GOOD);
        assertThat(send("low")).isEqualTo(new LlmReply("yes", 7, 2));
        assertThat(receivedKey).isEqualTo("Bearer the-key");
        assertThat(receivedBody).isEqualTo(JSON.readTree("""
                {"model":"the-model","messages":[{"role":"system","content":"be fair"},
                {"role":"user","content":"{\\"message\\":\\"hi\\"}"}],"max_completion_tokens":50,"temperature":0.5,
                "response_format":{"type":"json_object"},"reasoning_effort":"low"}"""));
    }

    @Test
    void leavesOutTheReasoningEffortIfItIsNotSet() throws LlmException {
        answer(200, GOOD);
        send("");
        assertThat(receivedBody.has("reasoning_effort")).isFalse();
    }

    @Test
    void turnsEveryKindOfFailureIntoAReason() {
        answer(503, "down");
        expect(Reason.SERVER_ERROR);
    }

    @Test
    void aWrongKeyIsRefused() {
        answer(401, "{}");
        expect(Reason.REFUSED);
    }

    @Test
    void anAnswerWithoutTextIsABadReply() {
        answer(200, "{\"choices\":[]}");
        expect(Reason.BAD_REPLY);
    }

    @Test
    void anAnswerThatIsNotJsonIsABadReply() {
        answer(200, "<html>");
        expect(Reason.BAD_REPLY);
    }

    @Test
    void a429SaysHowLongToWait() {
        answer(429, "{}", "Retry-After", "17");
        assertThatThrownBy(() -> send("")).isInstanceOfSatisfying(LlmException.class, e -> {
            assertThat(e.getReason()).isEqualTo(Reason.RATE_LIMITED);
            assertThat(e.getRetryAfter()).isEqualTo(Duration.ofSeconds(17));
        });
    }

    @Test
    void a429WithoutAUsableTimeMeansOneMinute() {
        answer(429, "{}", "Retry-After", "Wed, 21 Oct 2026 07:28:00 GMT");
        assertThatThrownBy(() -> send("")).isInstanceOfSatisfying(LlmException.class,
                e -> assertThat(e.getRetryAfter()).isEqualTo(Duration.ofMinutes(1)));
    }

    @Test
    void theTimeoutAlsoCoversASlowBody() {
        server.createContext("/v1/chat/completions", exchange -> {
            exchange.sendResponseHeaders(200, 0);
            exchange.getResponseBody().write('{');
            exchange.getResponseBody().flush();
            sleep(3000);
            exchange.close();
        });
        long start = System.nanoTime();
        expect(Reason.TIMEOUT);
        assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofMillis(1500));
    }

    @Test
    void noServerAtAll() {
        server.stop(0);
        expect(Reason.NO_CONNECTION);
    }

    @Test
    void aMistakeInTheSettingsNeverShowsTheKey() {
        for (LlmSettings wrong : new LlmSettings[] {
                new LlmSettings("no address", "the-key", "m", "", 1, 0, 1),
                new LlmSettings(url, "the-key\nsecond line", "m", "", 1, 0, 1)}) {
            assertThatThrownBy(() -> client.send(wrong, REQUEST, Duration.ofSeconds(1)))
                    .isInstanceOf(LlmException.class).hasNoCause().hasMessage("REFUSED");
        }
    }

    private static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
