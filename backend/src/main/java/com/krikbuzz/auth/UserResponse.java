package com.krikbuzz.auth;

/** The parts of a user that may leave the server. The password hash is not one of them. */
public record UserResponse(Long id, String email, String name, String role) {
}
