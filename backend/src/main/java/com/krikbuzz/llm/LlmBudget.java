package com.krikbuzz.llm;

import com.krikbuzz.shared.RateLimiter;
import java.time.Duration;
import org.springframework.stereotype.Component;

/** Counts the calls of each use, so that we stay below the limits of the provider. */
@Component
public class LlmBudget {

    private static final Duration MINUTE = Duration.ofMinutes(1);
    private static final Duration DAY = Duration.ofDays(1);

    private final RateLimiter limiter;

    public LlmBudget(RateLimiter limiter) {
        this.limiter = limiter;
    }

    /** Takes one call from the budget. false means that there is none left, so do not call. */
    boolean take(LlmUse use, LlmSettings settings) {
        if (settings.rpm() < 1 || settings.rpd() < 1) {
            return false;
        }
        // Without Redis we do not know how much of today's budget is used already, so take only a small part.
        int smallRpm = Math.max(1, settings.rpm() / 2);
        int smallRpd = Math.max(1, settings.rpd() / 10);
        return limiter.take("llm-minute:" + use, settings.rpm(), smallRpm, MINUTE) == 0
                && limiter.take("llm-day:" + use, settings.rpd(), smallRpd, DAY) == 0;
    }
}
