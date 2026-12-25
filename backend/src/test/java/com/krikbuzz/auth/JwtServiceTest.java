package com.krikbuzz.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.test.util.ReflectionTestUtils;

/** Needs no Spring and no Docker. */
class JwtServiceTest {

    @Test
    void secretShorterThan32BytesIsRefused() {
        assertThatThrownBy(() -> new JwtService("s".repeat(31)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("at least 32 bytes");
    }

    @Test
    void tokenHoldsUserIdAndRoleAndLastsOneDay() {
        JwtService service = new JwtService("s".repeat(32));
        User user = new User("a@example.com", "hash", "Asha");
        ReflectionTestUtils.setField(user, "id", 42L);

        Jwt token = service.read(service.createToken(user));

        assertThat(token.getSubject()).isEqualTo("42");
        assertThat(token.getClaimAsString("role")).isEqualTo("fan");
        assertThat(Duration.between(token.getIssuedAt(), token.getExpiresAt())).isEqualTo(Duration.ofHours(24));
    }
}
