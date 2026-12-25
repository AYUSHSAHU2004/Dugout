package com.krikbuzz;

import org.junit.jupiter.api.BeforeEach;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.test.web.servlet.client.RestTestClient;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** Starts the real app on a random port against a real PostgreSQL in Docker. */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
public abstract class IntegrationTest {

    // One container for all test classes. Testcontainers removes it when the tests end.
    @ServiceConnection
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

    static {
        postgres.start();
    }

    @LocalServerPort
    int port;

    protected RestTestClient http;

    @BeforeEach
    void createHttpClient() {
        http = RestTestClient.bindToServer().baseUrl("http://localhost:" + port).build();
    }
}
