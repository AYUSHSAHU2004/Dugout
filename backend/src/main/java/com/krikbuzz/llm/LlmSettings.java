package com.krikbuzz.llm;

import org.springframework.core.env.Environment;

/**
 * The env vars of one use. reasoningEffort is only sent if it is set, because its values differ per model.
 * rpm, rph and rpd are our own limits per minute, hour and day. Set them below those of the provider.
 * An rph of 0 means that there is no limit per hour.
 */
public record LlmSettings(
        String baseUrl, String apiKey, String model, String reasoningEffort, int rpm, int rph, int rpd) {

    // Low enough for a free plan.
    private static final int DEFAULT_RPM = 8;
    private static final int DEFAULT_RPD = 90;
    // Wickets and sixes come so often that they would use up the whole day in 40 minutes.
    private static final int DEFAULT_COMMENTARY_RPH = 15;
    // An innings ends about 12 times an hour. The others get the template sentences.
    private static final int DEFAULT_SUMMARY_RPH = 4;
    private static final int DEFAULT_SUMMARY_RPD = 30;

    static LlmSettings read(Environment env, LlmUse use) {
        String prefix = "LLM_" + use + "_";
        return new LlmSettings(
                text(env, prefix + "BASE_URL").replaceAll("/+$", ""),
                text(env, prefix + "API_KEY"),
                text(env, prefix + "MODEL"),
                text(env, prefix + "REASONING_EFFORT"),
                number(env, prefix + "RPM", DEFAULT_RPM),
                number(env, prefix + "RPH", defaultRph(use)),
                number(env, prefix + "RPD", use == LlmUse.SUMMARY ? DEFAULT_SUMMARY_RPD : DEFAULT_RPD));
    }

    private static int defaultRph(LlmUse use) {
        return switch (use) {
            case COMMENTARY -> DEFAULT_COMMENTARY_RPH;
            case SUMMARY -> DEFAULT_SUMMARY_RPH;
            case ASK, MODERATION -> 0;
        };
    }

    private static String text(Environment env, String name) {
        return env.getProperty(name, "").strip();
    }

    private static int number(Environment env, String name, int defaultValue) {
        String value = text(env, name);
        if (value.isEmpty()) {
            return defaultValue;
        }
        try {
            return Integer.parseInt(value);
        } catch (NumberFormatException e) {
            throw new IllegalStateException(name + " must be a whole number.");
        }
    }

    public boolean isComplete() {
        return !baseUrl.isEmpty() && !apiKey.isEmpty() && !model.isEmpty();
    }

    /** A record would print all its values, so the key could end up in a log. */
    @Override
    public String toString() {
        return "LlmSettings[" + model + ", rpm=" + rpm + ", rph=" + rph + ", rpd=" + rpd + "]";
    }
}
