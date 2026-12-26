package com.krikbuzz.llm;

import java.time.Duration;

/** Why a call failed. It never holds the key or any text of the request or the answer. */
public class LlmException extends Exception {

    public enum Reason {
        TIMEOUT,
        NO_CONNECTION,
        RATE_LIMITED,
        SERVER_ERROR,
        REFUSED,
        BAD_REPLY
    }

    private final Reason reason;
    private final Duration retryAfter;

    public LlmException(Reason reason) {
        this(reason, Duration.ZERO);
    }

    /** retryAfter is only used with RATE_LIMITED. */
    public LlmException(Reason reason, Duration retryAfter) {
        super(reason.name());
        this.reason = reason;
        this.retryAfter = retryAfter;
    }

    public Reason getReason() {
        return reason;
    }

    public Duration getRetryAfter() {
        return retryAfter;
    }
}
