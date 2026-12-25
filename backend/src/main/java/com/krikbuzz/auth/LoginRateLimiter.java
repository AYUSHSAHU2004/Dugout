package com.krikbuzz.auth;

import com.krikbuzz.web.ApiException;
import java.util.List;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/** Allows 10 failed logins per minute for each IP and email pair. */
@Component
public class LoginRateLimiter {

    private static final int MAX_FAILURES = 10;

    // Adds one. The first failure also starts the 60 second timer that deletes the counter.
    // As one script, Redis can never be left with a counter that has no timer.
    private static final RedisScript<Long> COUNT_FAILURE = RedisScript.of("""
            local count = redis.call('INCR', KEYS[1])
            if count == 1 then redis.call('EXPIRE', KEYS[1], 60) end
            return count
            """, Long.class);

    private final StringRedisTemplate redis;

    public LoginRateLimiter(StringRedisTemplate redis) {
        this.redis = redis;
    }

    public void check(String ip, String email) {
        String failures = redis.opsForValue().get(key(ip, email));
        if (failures != null && Integer.parseInt(failures) >= MAX_FAILURES) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED",
                    "Too many failed logins. Please wait a minute and try again.");
        }
    }

    public void recordFailure(String ip, String email) {
        redis.execute(COUNT_FAILURE, List.of(key(ip, email)));
    }

    private String key(String ip, String email) {
        return "login-failures:" + ip + ":" + email;
    }
}
