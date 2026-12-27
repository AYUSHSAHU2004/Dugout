package com.krikbuzz;

import com.krikbuzz.auth.AuthResponse;
import com.krikbuzz.llm.FakeLlmClient;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.client.RestTestClient;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.lifecycle.Startables;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** Starts the real app on a random port against a real PostgreSQL and Redis in Docker. */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT, properties = {
        // Must be a valid address, but the redis container below replaces it.
        "REDIS_URL=redis://replaced-by-container:6379",
        "JWT_SECRET=" + IntegrationTest.JWT_SECRET,
        "ADMIN_EMAIL=" + IntegrationTest.ADMIN_EMAIL,
        "ADMIN_PASSWORD=" + IntegrationTest.ADMIN_PASSWORD,
        // The demo match bowls one ball when the app starts and then stays still, so tests are not disturbed.
        "SIM_INTERVAL_MS=3600000",
        // Also hides the real keys in .env. FakeLlmClient answers for the uses that are set up.
        "LLM_COMMENTARY_API_KEY=test-key",
        "LLM_COMMENTARY_BASE_URL=http://llm.invalid",
        "LLM_COMMENTARY_MODEL=test-model",
        "LLM_COMMENTARY_RPM=1000",
        "LLM_COMMENTARY_RPH=0",
        "LLM_COMMENTARY_RPD=10000",
        "LLM_ASK_API_KEY=test-key",
        "LLM_ASK_BASE_URL=http://llm.invalid",
        "LLM_ASK_MODEL=test-model",
        "LLM_ASK_RPM=1000",
        "LLM_ASK_RPD=10000",
        "LLM_MODERATION_API_KEY=test-key",
        "LLM_MODERATION_BASE_URL=http://llm.invalid",
        "LLM_MODERATION_MODEL=test-model",
        "LLM_MODERATION_RPM=1000",
        "LLM_MODERATION_RPD=10000",
        // Not set up, so that no innings that ends in another test calls the fake AI. SummaryTest has its own.
        "LLM_SUMMARY_API_KEY="
})
public abstract class IntegrationTest {

    @TestConfiguration
    static class NoRealLlm {

        @Bean
        @Primary
        FakeLlmClient fakeLlmClient() {
            return new FakeLlmClient();
        }
    }

    // These values exist only in the tests.
    protected static final String JWT_SECRET = "test-secret-that-is-at-least-32-bytes";
    protected static final String ADMIN_EMAIL = "admin@test.example";
    protected static final String ADMIN_PASSWORD = "test-admin-password";

    // One pair of containers for all test classes. Testcontainers removes them when the tests end.
    @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

    @ServiceConnection(name = "redis")
    static final GenericContainer<?> redis = new GenericContainer<>("redis:8-alpine").withExposedPorts(6379);

    static {
        Startables.deepStart(postgres, redis).join();
    }

    protected static void freezeRedis() {
        redis.getDockerClient().pauseContainerCmd(redis.getContainerId()).exec();
    }

    protected static void unfreezeRedis() {
        redis.getDockerClient().unpauseContainerCmd(redis.getContainerId()).exec();
    }

    /** A second app instance next to the one of the test, with the same database and Redis. Close it at the end. */
    protected static ConfigurableApplicationContext startSecondInstance() {
        return new SpringApplicationBuilder(KrikbuzzApplication.class).run(
                "--server.port=0",
                "--DB_URL=" + postgres.getJdbcUrl(),
                "--DB_USER=" + postgres.getUsername(),
                "--DB_PASSWORD=" + postgres.getPassword(),
                "--REDIS_URL=redis://" + redis.getHost() + ":" + redis.getMappedPort(6379),
                "--JWT_SECRET=" + JWT_SECRET,
                "--ADMIN_EMAIL=" + ADMIN_EMAIL,
                "--ADMIN_PASSWORD=" + ADMIN_PASSWORD,
                "--SIM_INTERVAL_MS=3600000",
                // No keys, so it never calls a real provider.
                "--LLM_COMMENTARY_API_KEY=", "--LLM_ASK_API_KEY=", "--LLM_MODERATION_API_KEY=",
                "--LLM_SUMMARY_API_KEY=");
    }

    @LocalServerPort
    protected int port;

    protected RestTestClient http;

    @BeforeEach
    void createHttpClient() {
        http = RestTestClient.bindToServer().baseUrl("http://localhost:" + port).build();
    }

    protected RestTestClient.ResponseSpec post(String path, Map<String, ?> body) {
        return http.post().uri(path).contentType(MediaType.APPLICATION_JSON).body(body).exchange();
    }

    protected AuthResponse signup(String email) {
        return post("/api/auth/signup", Map.of("email", email, "password", "password123", "name", "Test Fan"))
                .expectStatus().isCreated()
                .expectBody(AuthResponse.class).returnResult().getResponseBody();
    }

    protected AuthResponse loginAsAdmin() {
        return post("/api/auth/login", Map.of("email", ADMIN_EMAIL, "password", ADMIN_PASSWORD))
                .expectStatus().isOk()
                .expectBody(AuthResponse.class).returnResult().getResponseBody();
    }
}
