package com.krikbuzz.llm;

import java.time.Duration;

/** Sends one request to the provider. HttpLlmClient is the real one, and the tests use FakeLlmClient. */
public interface LlmClient {

    /** Returns or throws within the timeout. */
    LlmReply send(LlmSettings settings, LlmRequest request, Duration timeout) throws LlmException;
}
