package com.krikbuzz.shared;

import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.stereotype.Component;

/**
 * Allows at most max uses of a key in any stretch of time as long as the window, whenever that stretch begins.
 * Chat uses it for messages per user, and LlmBudget for calls per minute and per day.
 */
@Component
public class RateLimiter {

    // The sorted set holds one entry per use, sorted by its time. Redis runs a script as one step, so two
    // requests at the same moment can never both take the last place. The time is Redis's own clock, so all
    // app instances agree. Returns 0 if allowed, otherwise the ms until the oldest use leaves the window.
    private static final RedisScript<Long> TAKE = RedisScript.of("""
            local time = redis.call('TIME')
            local now = time[1] * 1000 + math.floor(time[2] / 1000)
            local max = tonumber(ARGV[1])
            local window = tonumber(ARGV[2])
            redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
            if redis.call('ZCARD', KEYS[1]) < max then
                redis.call('ZADD', KEYS[1], now, ARGV[3])
                redis.call('PEXPIRE', KEYS[1], window)
                return 0
            end
            local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
            return oldest[2] + window - now
            """, Long.class);

    private final StringRedisTemplate redis;
    private final RedisGuard guard;
    private final MemoryRateLimiter memory = new MemoryRateLimiter(System::currentTimeMillis);

    public RateLimiter(StringRedisTemplate redis, RedisGuard guard) {
        this.redis = redis;
        this.guard = guard;
    }

    /**
     * Counts one use. Returns 0 if it is allowed. Otherwise it is not counted, and the answer is how many
     * ms to wait. maxWithoutRedis is the limit while Redis is down and this instance counts alone.
     * Both limits must be at least 1.
     */
    public long take(String key, int max, int maxWithoutRedis, Duration window) {
        return guard.run(
                () -> redis.execute(TAKE, List.of("rate:" + key), String.valueOf(max),
                        String.valueOf(window.toMillis()), UUID.randomUUID().toString()),
                () -> memory.take(key, maxWithoutRedis, window.toMillis()));
    }
}
