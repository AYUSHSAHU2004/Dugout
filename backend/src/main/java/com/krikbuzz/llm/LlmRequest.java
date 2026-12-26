package com.krikbuzz.llm;

/**
 * system holds our instructions and user holds the data. json asks the model to answer with a JSON object.
 * temperature 0 gives the same answer for the same question. A higher one gives more varied text.
 */
public record LlmRequest(String system, String user, int maxTokens, double temperature, boolean json) {
}
