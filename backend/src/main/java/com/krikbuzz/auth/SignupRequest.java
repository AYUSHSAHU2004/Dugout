package com.krikbuzz.auth;

/** There is no role here on purpose. A "role" in the body has nowhere to go and is ignored. */
public record SignupRequest(String email, String password, String name) {
}
