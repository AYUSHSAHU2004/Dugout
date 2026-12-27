package com.krikbuzz.live;

import com.krikbuzz.shared.RedisGuard;
import java.util.List;
import java.util.UUID;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.stereotype.Component;

/** Tells the other app instances how many fans are connected here, and finds out how many they have. */
@Component
public class Presence {

    // Every instance reports every 5 seconds. One that has been silent for longer than this has crashed.
    private static final String FORGET_AFTER_MS = "12000";

    // One hash for each match, with one field for each instance. Redis deletes a field that is not renewed.
    // Returns the sum of all fields except our own.
    private static final RedisScript<Long> REPORT = RedisScript.of("""
            redis.call('HSET', KEYS[1], ARGV[1], ARGV[2])
            redis.call('HPEXPIRE', KEYS[1], ARGV[3], 'FIELDS', 1, ARGV[1])
            local total = 0
            for _, count in ipairs(redis.call('HVALS', KEYS[1])) do
                total = total + tonumber(count)
            end
            return total - tonumber(ARGV[2])
            """, Long.class);

    private final StringRedisTemplate redis;
    private final RedisGuard guard;
    // Different for every start of the app.
    private final String instance = UUID.randomUUID().toString();

    public Presence(StringRedisTemplate redis, RedisGuard guard) {
        this.redis = redis;
        this.guard = guard;
    }

    /** fansHere is the count of this instance. Returns the count of all others, or 0 while Redis is down. */
    long report(String matchId, int fansHere) {
        return guard.run(
                () -> redis.execute(REPORT, List.of("presence:" + matchId), instance,
                        String.valueOf(fansHere), FORGET_AFTER_MS),
                () -> 0L);
    }
}
