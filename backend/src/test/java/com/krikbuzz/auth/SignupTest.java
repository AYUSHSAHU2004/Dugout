package com.krikbuzz.auth;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.IntegrationTest;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;

class SignupTest extends IntegrationTest {

    @Autowired
    JdbcTemplate jdbc;

    @Test
    void signupReturnsTokenAndCleanedUserWithoutHash() {
        post("/api/auth/signup", Map.of("email", "  New.Fan@Example.com ", "password", "password123", "name", "  Asha  "))
                .expectStatus().isCreated()
                .expectBody()
                .jsonPath("$.length()").isEqualTo(2)
                .jsonPath("$.token").isNotEmpty()
                .jsonPath("$.user.length()").isEqualTo(4)
                .jsonPath("$.user.id").isNumber()
                .jsonPath("$.user.email").isEqualTo("new.fan@example.com")
                .jsonPath("$.user.name").isEqualTo("Asha")
                .jsonPath("$.user.role").isEqualTo("fan");
    }

    @Test
    void passwordIsStoredAsBcryptCost10() {
        signup("hash@example.com");

        String hash = jdbc.queryForObject(
                "SELECT password_hash FROM users WHERE email = 'hash@example.com'", String.class);
        assertThat(hash).startsWith("$2a$10$");
    }

    @Test
    void duplicateEmailReturns409EvenInDifferentLetterCase() {
        signup("twice@example.com");

        for (String email : new String[] {"twice@example.com", "TWICE@Example.COM"}) {
            post("/api/auth/signup", Map.of("email", email, "password", "password123", "name", "Other"))
                    .expectStatus().isEqualTo(409)
                    .expectBody().jsonPath("$.error").isEqualTo("EMAIL_TAKEN");
        }
    }

    @Test
    void roleInTheBodyIsIgnored() {
        AuthResponse response = post("/api/auth/signup", Map.of("email", "sneaky@example.com",
                "password", "password123", "name", "Sneaky", "role", "admin"))
                .expectStatus().isCreated()
                .expectBody(AuthResponse.class).returnResult().getResponseBody();

        assertThat(response.user().role()).isEqualTo("fan");
        assertThat(jdbc.queryForObject("SELECT role FROM users WHERE email = 'sneaky@example.com'", String.class))
                .isEqualTo("fan");
        // The token must not carry the admin role either.
        http.post().uri("/api/matches/sandbox/simulate").header("Authorization", "Bearer " + response.token())
                .exchange().expectStatus().isForbidden();
    }

    static Stream<Arguments> badInput() {
        return Stream.of(
                Arguments.of("no @ in email", Map.of("email", "nope", "password", "password123", "name", "A")),
                Arguments.of("no domain ending", Map.of("email", "a@b", "password", "password123", "name", "A")),
                Arguments.of("space in email", Map.of("email", "a b@x.com", "password", "password123", "name", "A")),
                Arguments.of("missing email", Map.of("password", "password123", "name", "A")),
                Arguments.of("7 character password", Map.of("email", "bad@x.com", "password", "1234567", "name", "A")),
                Arguments.of("73 byte password", Map.of("email", "bad@x.com", "password", "p".repeat(73), "name", "A")),
                Arguments.of("25 characters but 75 bytes",
                        Map.of("email", "bad@x.com", "password", "\u20b9".repeat(25), "name", "A")),
                Arguments.of("missing password", Map.of("email", "bad@x.com", "name", "A")),
                Arguments.of("blank name", Map.of("email", "bad@x.com", "password", "password123", "name", "   ")),
                Arguments.of("51 character name",
                        Map.of("email", "bad@x.com", "password", "password123", "name", "n".repeat(51))),
                Arguments.of("control character in name",
                        Map.of("email", "bad@x.com", "password", "password123", "name", "a\u0000b")),
                Arguments.of("missing name", Map.of("email", "bad@x.com", "password", "password123")));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("badInput")
    void badInputReturns400(String reason, Map<String, String> body) {
        post("/api/auth/signup", body)
                .expectStatus().isBadRequest()
                .expectBody()
                .jsonPath("$.error").isEqualTo("INVALID_INPUT")
                .jsonPath("$.message").isNotEmpty();
    }

    @Test
    void brokenJsonReturns400() {
        http.post().uri("/api/auth/signup").contentType(MediaType.APPLICATION_JSON).body("{not json").exchange()
                .expectStatus().isBadRequest()
                .expectBody().jsonPath("$.error").isEqualTo("INVALID_INPUT");
    }

    @Test
    void longestAllowedPasswordAndNameWork() {
        post("/api/auth/signup", Map.of("email", "limits@example.com", "password", "p".repeat(72), "name", "n".repeat(50)))
                .expectStatus().isCreated();
        post("/api/auth/login", Map.of("email", "limits@example.com", "password", "p".repeat(72)))
                .expectStatus().isOk();
    }
}
