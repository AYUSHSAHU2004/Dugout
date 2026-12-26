package com.krikbuzz.web;

import org.springframework.http.HttpStatus;

/** Thrown anywhere in the app to end the request with this status and error JSON. */
public class ApiException extends RuntimeException {

    private final HttpStatus status;
    private final String code;
    private final Long retryAfterSeconds;

    public ApiException(HttpStatus status, String code, String message) {
        this(status, code, message, null);
    }

    /** For a 429: retryAfterSeconds becomes the Retry-After header. */
    public ApiException(HttpStatus status, String code, String message, Long retryAfterSeconds) {
        super(message);
        this.status = status;
        this.code = code;
        this.retryAfterSeconds = retryAfterSeconds;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getCode() {
        return code;
    }

    /** null if there is no waiting time. */
    public Long getRetryAfterSeconds() {
        return retryAfterSeconds;
    }
}
