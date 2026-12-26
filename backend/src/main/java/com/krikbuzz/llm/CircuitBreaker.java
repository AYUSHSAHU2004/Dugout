package com.krikbuzz.llm;

import java.time.Duration;
import java.util.function.LongSupplier;

/** Stops the calls of one use for a while when the provider is broken or asks us to wait. */
class CircuitBreaker {

    private static final int MAX_FAILURES = 5;
    private static final Duration PAUSE = Duration.ofSeconds(60);

    private final LongSupplier clock;
    private int failuresInARow;
    private long pausedUntil;

    CircuitBreaker(LongSupplier clock) {
        this.clock = clock;
    }

    synchronized boolean isPaused() {
        return clock.getAsLong() < pausedUntil;
    }

    synchronized void succeeded() {
        failuresInARow = 0;
    }

    /** The count is kept during the pause. So if the first call after it fails too, the next pause begins. */
    synchronized void failed() {
        failuresInARow++;
        if (failuresInARow >= MAX_FAILURES) {
            pauseFor(PAUSE);
        }
    }

    synchronized void pauseFor(Duration time) {
        pausedUntil = Math.max(pausedUntil, clock.getAsLong() + time.toMillis());
    }
}
