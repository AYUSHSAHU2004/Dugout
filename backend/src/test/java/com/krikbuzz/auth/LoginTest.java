package com.krikbuzz.auth;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.IntegrationTest;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.client.RestTestClient;

class LoginTest extends IntegrationTest {

    @Autowired
    StringRedisTemplate redis;

    @Test
    void loginWorksInAnyLetterCase() {
        signup("login@example.com");

        post("/api/auth/login", Map.of("email", " LOGIN@example.com ", "password", "password123"))
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.length()").isEqualTo(2)
                .jsonPath("$.token").isNotEmpty()
                .jsonPath("$.user.length()").isEqualTo(4)
                .jsonPath("$.user.email").isEqualTo("login@example.com");
    }

    @Test
    void wrongPasswordAndUnknownEmailGiveTheSame401() {
        signup("known@example.com");

        String wrongPassword = failedLogin("known@example.com", "wrong-password");
        String unknownEmail = failedLogin("unknown@example.com", "wrong-password");
        // Longer than BCrypt accepts. It must be a normal failure, not a server error.
        String tooLong = failedLogin("known@example.com", "p".repeat(200));

        assertThat(wrongPassword).contains("INVALID_CREDENTIALS").isEqualTo(unknownEmail).isEqualTo(tooLong);
    }

    @Test
    void missingFieldsReturn400() {
        post("/api/auth/login", Map.of("email", "known@example.com")).expectStatus().isBadRequest();
        post("/api/auth/login", Map.of("password", "password123")).expectStatus().isBadRequest();
    }

    @Test
    void eleventhLoginInAMinuteIsBlockedAfterTenFailures() {
        signup("target@example.com");
        for (int i = 0; i < 10; i++) {
            failedLogin("target@example.com", "wrong-password");
        }

        // Even the right password has to wait now, in any letter case.
        post("/api/auth/login", Map.of("email", "Target@example.com", "password", "password123"))
                .expectStatus().isEqualTo(429)
                .expectBody().jsonPath("$.error").isEqualTo("RATE_LIMITED");

        // Another email from the same IP is not affected.
        failedLogin("someone.else@example.com", "wrong-password");

        // The block ends by itself: once the counter's timer runs out, login works again.
        Set<String> keys = redis.keys("login-failures:*:target@example.com");
        assertThat(keys).hasSize(1);
        String key = keys.iterator().next();
        assertThat(redis.getExpire(key)).isBetween(1L, 60L);
        redis.delete(key);
        post("/api/auth/login", Map.of("email", "target@example.com", "password", "password123"))
                .expectStatus().isOk();
    }

    @Test
    void limitCountsTheIpFromCaddyAndIgnoresOtherIpHeaders() {
        signup("proxied@example.com");
        for (int i = 0; i < 10; i++) {
            // New made-up values in the other IP headers must not start a new count.
            loginThroughProxy("203.0.113.7", "198.51.100." + i, "wrong-password").expectStatus().isUnauthorized();
        }

        loginThroughProxy("203.0.113.7", "198.51.100.99", "password123").expectStatus().isEqualTo(429);
        // The real owner of the account, at another IP, can still log in.
        loginThroughProxy("203.0.113.8", "203.0.113.7", "password123").expectStatus().isOk();
    }

    @Test
    void successfulLoginsAreNotCounted() {
        signup("regular@example.com");
        for (int i = 0; i < 12; i++) {
            post("/api/auth/login", Map.of("email", "regular@example.com", "password", "password123"))
                    .expectStatus().isOk();
        }
    }

    /** The test runs on this computer, which counts as a proxy, so Tomcat reads X-Real-IP. */
    private RestTestClient.ResponseSpec loginThroughProxy(String realIp, String madeUpIp, String password) {
        return http.post().uri("/api/auth/login")
                .header("X-Real-IP", realIp)
                .header("X-Forwarded-For", madeUpIp)
                .header("CF-Connecting-IP", madeUpIp)
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("email", "proxied@example.com", "password", password))
                .exchange();
    }

    private String failedLogin(String email, String password) {
        return post("/api/auth/login", Map.of("email", email, "password", password))
                .expectStatus().isUnauthorized()
                .expectBody(String.class).returnResult().getResponseBody();
    }
}
