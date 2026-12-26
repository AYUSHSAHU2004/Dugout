package com.krikbuzz.llm;

public record LlmReply(String text, int tokensIn, int tokensOut) {
}
