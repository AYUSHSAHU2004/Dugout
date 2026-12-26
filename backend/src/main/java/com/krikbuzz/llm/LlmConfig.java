package com.krikbuzz.llm;

import java.util.EnumMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;

@Configuration
public class LlmConfig {

    private static final Logger log = LoggerFactory.getLogger(LlmConfig.class);

    @Bean
    LlmService llmService(Environment env, LlmClient client, LlmBudget budget) {
        Map<LlmUse, LlmSettings> settings = new EnumMap<>(LlmUse.class);
        for (LlmUse use : LlmUse.values()) {
            LlmSettings one = LlmSettings.read(env, use);
            settings.put(use, one);
            log.info("LLM for {}: {}", use, one.isComplete() ? one : "not set up, using the fallback");
        }
        return new LlmService(settings, client, budget, System::currentTimeMillis);
    }
}
