package com.krikbuzz;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

/** Uses the small index.html and assets/app.js in src/test/resources/static. */
class RoutingTest extends IntegrationTest {

    private static final String INDEX = "<!doctype html>\n<title>test index page</title>\n";

    @ParameterizedTest
    @ValueSource(strings = {"/", "/login", "/matches/demo", "/apidocs", "/wsx"})
    void uiPathsReturnIndexHtml(String path) {
        http.get().uri(path).exchange()
                .expectStatus().isOk()
                .expectHeader().contentTypeCompatibleWith(MediaType.TEXT_HTML)
                .expectBody(String.class).isEqualTo(INDEX);
    }

    @Test
    void realFilesAreServed() {
        http.get().uri("/assets/app.js").exchange()
                .expectStatus().isOk()
                .expectBody(String.class).isEqualTo("console.log(\"test asset\");\n");
    }

    @Test
    void onlyFilesWithAHashInTheirNameMayBeCached() {
        http.get().uri("/assets/app.js").exchange()
                .expectHeader().valueEquals("Cache-Control", "max-age=31536000, public, immutable");
        // A cached index.html would keep pointing to the files of the version before, and a cached sw.js would
        // hide a new version.
        for (String path : new String[] {"/", "/matches/demo", "/sw.js", "/api/matches", "/assets/missing.js"}) {
            http.get().uri(path).exchange()
                    .expectHeader().valueMatches("Cache-Control", "no-cache, no-store.*");
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"/api", "/api/nope", "/api/a/b", "/ws/nope", "/assets/missing.js"})
    void unknownApiWsAndFilePathsReturnJson404(String path) {
        // A browser asks for HTML first. It must still get JSON here.
        http.get().uri(path).accept(MediaType.TEXT_HTML).exchange()
                .expectStatus().isNotFound()
                .expectHeader().contentType(MediaType.APPLICATION_JSON)
                .expectBody()
                .jsonPath("$.error").isEqualTo("NOT_FOUND")
                .jsonPath("$.message").isNotEmpty()
                .jsonPath("$.length()").isEqualTo(2);
    }

    @Test
    void unknownApiPathReturnsJson404ForPost() {
        http.post().uri("/api/nope").exchange()
                .expectStatus().isNotFound()
                .expectBody().jsonPath("$.error").isEqualTo("NOT_FOUND");
    }

    @Test
    void wrongMethodReturnsJson405() {
        http.post().uri("/api/health").exchange()
                .expectStatus().isEqualTo(405)
                .expectBody()
                .jsonPath("$.error").isEqualTo("METHOD_NOT_ALLOWED")
                .jsonPath("$.length()").isEqualTo(2);
    }
}
