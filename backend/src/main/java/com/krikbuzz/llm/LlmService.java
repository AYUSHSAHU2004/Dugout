package com.krikbuzz.llm;

import com.krikbuzz.llm.LlmException.Reason;
import java.time.Duration;
import java.util.EnumMap;
import java.util.Map;
import java.util.Optional;
import java.util.function.LongSupplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The only way to use an LLM. An empty answer means "use your fallback", whatever the reason was.
 * It never waits for budget and never takes longer than the timeout.
 */
public class LlmService {

    private static final Logger log = LoggerFactory.getLogger(LlmService.class);
    // With less time than this left, a call would only fail.
    private static final long MIN_TIME_MS = 200;

    private final Map<LlmUse, LlmSettings> settings;
    private final LlmClient client;
    private final LlmBudget budget;
    private final Map<LlmUse, CircuitBreaker> breakers = new EnumMap<>(LlmUse.class);

    LlmService(Map<LlmUse, LlmSettings> settings, LlmClient client, LlmBudget budget, LongSupplier clock) {
        this.settings = settings;
        this.client = client;
        this.budget = budget;
        for (LlmUse use : LlmUse.values()) {
            breakers.put(use, new CircuitBreaker(clock));
        }
    }

    public Optional<String> ask(LlmUse use, LlmRequest request, Duration timeout) {
        long start = System.nanoTime();
        if (!settings.get(use).isComplete()) {
            return Optional.empty();
        }
        // Twice at most. Only an error on the provider's side (5xx) is worth a second try.
        for (int attempt = 1; attempt <= 2; attempt++) {
            if (breakers.get(use).isPaused()) {
                log.info("LLM {}: skipped, paused", use);
                return Optional.empty();
            }
            if (!budget.take(use, settings.get(use))) {
                log.info("LLM {}: skipped, no budget left", use);
                return Optional.empty();
            }
            Duration timeLeft = timeout.minusNanos(System.nanoTime() - start);
            if (timeLeft.toMillis() < MIN_TIME_MS) {
                log.info("LLM {}: skipped, no time left", use);
                return Optional.empty();
            }
            try {
                return Optional.of(call(use, request, timeLeft));
            } catch (LlmException e) {
                if (e.getReason() != Reason.SERVER_ERROR) {
                    return Optional.empty();
                }
            }
        }
        return Optional.empty();
    }

    private String call(LlmUse use, LlmRequest request, Duration timeout) throws LlmException {
        CircuitBreaker breaker = breakers.get(use);
        long start = System.nanoTime();
        try {
            LlmReply reply = client.send(settings.get(use), request, timeout);
            breaker.succeeded();
            log.info("LLM {}: ok, {} ms, {} tokens in, {} out",
                    use, msSince(start), reply.tokensIn(), reply.tokensOut());
            return reply.text();
        } catch (LlmException e) {
            // The provider works, it only wants us to wait. So this does not count as a failure.
            if (e.getReason() == Reason.RATE_LIMITED) {
                breaker.pauseFor(e.getRetryAfter());
            } else {
                breaker.failed();
            }
            log.warn("LLM {}: {}, {} ms", use, e.getReason(), msSince(start));
            throw e;
        }
    }

    private long msSince(long start) {
        return Duration.ofNanos(System.nanoTime() - start).toMillis();
    }
}
