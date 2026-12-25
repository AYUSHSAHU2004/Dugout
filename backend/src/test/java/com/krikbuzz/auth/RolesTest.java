package com.krikbuzz.auth;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.IntegrationTest;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.test.web.servlet.client.RestTestClient;

class RolesTest extends IntegrationTest {

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    AdminSeeder adminSeeder;

    @Test
    void adminMaySimulate() {
        AuthResponse admin = loginAsAdmin();

        assertThat(admin.user().role()).isEqualTo("admin");
        simulate(admin.token()).expectStatus().isOk();
    }

    @Test
    void fanGets403() {
        simulate(signup("fan@example.com").token())
                .expectStatus().isForbidden()
                .expectHeader().contentType(MediaType.APPLICATION_JSON)
                .expectBody()
                .jsonPath("$.length()").isEqualTo(2)
                .jsonPath("$.error").isEqualTo("FORBIDDEN")
                .jsonPath("$.message").isNotEmpty();
    }

    @Test
    void noTokenGets401() {
        expectUnauthorized(http.post().uri("/api/matches/sandbox/simulate").exchange());
    }

    @Test
    void tamperedTokenGets401() {
        String[] parts = signup("tamper@example.com").token().split("\\.");

        // Change the role inside a real fan token and keep the old signature.
        String claims = new String(Base64.getUrlDecoder().decode(parts[1]));
        String adminClaims = claims.replace("\"fan\"", "\"admin\"");
        assertThat(adminClaims).isNotEqualTo(claims);
        String tampered = parts[0] + "." + encode(adminClaims) + "." + parts[2];
        expectUnauthorized(simulate(tampered));

        // Claim that the token needs no signature.
        expectUnauthorized(simulate(encode("{\"alg\":\"none\"}") + "." + encode(adminClaims) + "."));
    }

    @Test
    void tokenSignedWithAnotherSecretGets401() {
        expectUnauthorized(simulate(adminToken("another-secret-that-is-32-bytes-long!", Instant.now())));
    }

    @Test
    void expiredTokenGets401() {
        // The same token made now is accepted, so the 401 is only because of the age.
        simulate(adminToken(JWT_SECRET, Instant.now())).expectStatus().isOk();

        Instant justOver24HoursAgo = Instant.now().minus(Duration.ofHours(24)).minusSeconds(2);
        expectUnauthorized(simulate(adminToken(JWT_SECRET, justOver24HoursAgo)));
    }

    @Test
    void badTokenDoesNotBreakPublicPaths() {
        http.get().uri("/api/health").header("Authorization", "Bearer rubbish").exchange()
                .expectStatus().isOk();
    }

    @Test
    void seedingAgainTakesOverAnAccountThatUsesTheAdminEmail() {
        // As if a fan had signed up with the admin email before the first seeding.
        jdbc.update("UPDATE users SET role = 'fan', password_hash = 'old' WHERE email = ?", ADMIN_EMAIL);

        adminSeeder.run(null);

        assertThat(loginAsAdmin().user().role()).isEqualTo("admin");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM users WHERE role = 'admin'", Integer.class)).isEqualTo(1);
    }

    private RestTestClient.ResponseSpec simulate(String token) {
        return http.post().uri("/api/matches/sandbox/simulate").header("Authorization", "Bearer " + token).exchange();
    }

    private void expectUnauthorized(RestTestClient.ResponseSpec response) {
        response.expectStatus().isUnauthorized()
                .expectHeader().contentType(MediaType.APPLICATION_JSON)
                .expectBody()
                .jsonPath("$.length()").isEqualTo(2)
                .jsonPath("$.error").isEqualTo("UNAUTHORIZED")
                .jsonPath("$.message").isNotEmpty();
    }

    private String encode(String text) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(text.getBytes());
    }

    private String adminToken(String secret, Instant issuedAt) {
        NimbusJwtEncoder encoder = new NimbusJwtEncoder(
                new ImmutableSecret<>(new SecretKeySpec(secret.getBytes(), "HmacSHA256")));
        JwtClaimsSet claims = JwtClaimsSet.builder().subject("1").claim("role", "admin")
                .issuedAt(issuedAt).expiresAt(issuedAt.plus(Duration.ofHours(24))).build();
        return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
                .getTokenValue();
    }
}
