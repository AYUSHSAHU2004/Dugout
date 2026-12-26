package com.krikbuzz.shared;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.Map;
import java.util.function.LongSupplier;

/** The same sliding window as in RateLimiter, but in memory. Only used while Redis is down. */
class MemoryRateLimiter {

    private static final int MAX_KEYS = 10_000;

    // The times of the uses that still count, oldest first.
    private final Map<String, Deque<Long>> usesByKey = new HashMap<>();
    private final LongSupplier clock;

    MemoryRateLimiter(LongSupplier clock) {
        this.clock = clock;
    }

    synchronized long take(String key, int max, long windowMs) {
        long now = clock.getAsLong();
        // A long outage must not fill the memory. Starting again from zero is the smaller problem.
        if (usesByKey.size() >= MAX_KEYS && !usesByKey.containsKey(key)) {
            usesByKey.clear();
        }
        Deque<Long> uses = usesByKey.computeIfAbsent(key, k -> new ArrayDeque<>());
        while (!uses.isEmpty() && uses.peekFirst() <= now - windowMs) {
            uses.removeFirst();
        }
        if (uses.size() < max) {
            uses.addLast(now);
            return 0;
        }
        return uses.peekFirst() + windowMs - now;
    }
}
