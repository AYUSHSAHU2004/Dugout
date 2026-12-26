package com.krikbuzz.llm;

import com.krikbuzz.shared.RateLimiter;
import com.krikbuzz.shared.RedisGuard;
import java.util.EnumMap;
import java.util.Map;
import java.util.function.LongSupplier;
import org.springframework.data.redis.core.StringRedisTemplate;

/** Builds an LlmService without Spring and without Redis, so its budget is the one in memory. */
public final class TestLlm {

    public static final LlmSettings SETTINGS = settings("test-key", 100, 1000);

    private TestLlm() {
    }

    public static LlmSettings settings(String key, int rpm, int rpd) {
        return new LlmSettings("http://llm.invalid", key, "test-model", "", rpm, 0, rpd);
    }

    public static LlmService service(LlmClient client, LlmSettings settings) {
        return service(client, settings, System::currentTimeMillis);
    }

    static LlmService service(LlmClient client, LlmSettings settings, LongSupplier clock) {
        Map<LlmUse, LlmSettings> all = new EnumMap<>(LlmUse.class);
        for (LlmUse use : LlmUse.values()) {
            all.put(use, settings);
        }
        return new LlmService(all, client, new LlmBudget(new RateLimiter(deadRedis(), new RedisGuard())), clock);
    }

    /** It has no connection, so every command fails. */
    public static StringRedisTemplate deadRedis() {
        return new StringRedisTemplate();
    }
}
