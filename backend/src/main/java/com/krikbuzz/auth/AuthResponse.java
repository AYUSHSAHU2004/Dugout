package com.krikbuzz.auth;

public record AuthResponse(String token, UserResponse user) {
}
