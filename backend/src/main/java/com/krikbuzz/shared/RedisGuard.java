package com.krikbuzz.shared;

import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Runs something in Redis, or the fallback if Redis is down.
 *
 * With Redis down, every command waits 2 seconds before it fails, and one chat message needs several of them.
 * So after a failure all callers use their fallback at once, and Redis is tried again 5 seconds later.
 */
@Component
public class RedisGuard {

    private static final Logger log = LoggerFactory.getLogger(RedisGuard.class);
    private static final long PAUSE_MS = 5000;

    // 0 means that Redis works.
    private volatile long downUntil;

    public <T> T run(Supplier<T> inRedis, Supplier<T> fallback) {
        if (System.currentTimeMillis() < downUntil) {
            return fallback.get();
        }
        try {
            return inRedis.get();
        } catch (RuntimeException e) {
            downUntil = System.currentTimeMillis() + PAUSE_MS;
            log.warn("Redis failed, using the fallback for {} ms: {}", PAUSE_MS, e.getMessage());
            return fallback.get();
        }
    }
}
