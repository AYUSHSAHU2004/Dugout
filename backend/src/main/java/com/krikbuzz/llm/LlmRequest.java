package com.krikbuzz.llm;

/** system holds our instructions and user holds the data. json asks the model to answer with a JSON object. */
public record LlmRequest(String system, String user, int maxTokens, boolean json) {
}
