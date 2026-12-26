package com.krikbuzz.shared;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;

class MemoryRateLimiterTest {

    private final AtomicLong now = new AtomicLong(1000);
    private final MemoryRateLimiter limiter = new MemoryRateLimiter(now::get);

    @Test
    void theWindowSlides() {
        assertThat(limiter.take("a", 2, 100)).isZero();
        now.addAndGet(60);
        assertThat(limiter.take("a", 2, 100)).isZero();
        assertThat(limiter.take("a", 2, 100)).isEqualTo(40);

        // Only the first use has left the window, so there is room for one, not for two.
        now.addAndGet(40);
        assertThat(limiter.take("a", 2, 100)).isZero();
        assertThat(limiter.take("a", 2, 100)).isEqualTo(60);
    }

    @Test
    void keysDoNotDisturbEachOther() {
        assertThat(limiter.take("a", 1, 100)).isZero();
        assertThat(limiter.take("b", 1, 100)).isZero();
        assertThat(limiter.take("a", 1, 100)).isEqualTo(100);
    }
}
