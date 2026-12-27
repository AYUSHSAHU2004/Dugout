package com.krikbuzz.llm;

/** What the app uses an LLM for. Each use has its own env vars, for example LLM_ASK_MODEL. */
public enum LlmUse {
    COMMENTARY,
    ASK,
    MODERATION,
    SUMMARY
}
