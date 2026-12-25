package com.krikbuzz;

import org.junit.jupiter.api.Test;

class HealthTest extends IntegrationTest {

    @Test
    void healthReturnsExactlyStatusOk() {
        http.get().uri("/api/health").exchange()
                .expectStatus().isOk()
                .expectBody(String.class).isEqualTo("{\"status\":\"ok\"}");
    }
}
