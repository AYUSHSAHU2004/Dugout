package com.krikbuzz.auth;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.IntegrationTest;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.client.RestTestClient;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/** The optional second admin, and what an admin may do. */
class EvaluatorAdminTest extends IntegrationTest {

    private static final String EMAIL = "evaluator@test.example";
    private static final String PASSWORD = "test-evaluator-password";

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    PasswordEncoder passwordEncoder;

    @Autowired
    @Qualifier("requestMappingHandlerMapping")
    RequestMappingHandlerMapping endpoints;

    @AfterEach
    void removeTheEvaluator() {
        jdbc.update("DELETE FROM users WHERE email = ?", EMAIL);
    }

    @Test
    void theEvaluatorIsASecondAdmin() {
        seeder(EMAIL, PASSWORD).run(null);

        AuthResponse evaluator = loginAsEvaluator();
        assertThat(evaluator.user().role()).isEqualTo("admin");
        assertThat(evaluator.user().id()).isNotEqualTo(loginAsAdmin().user().id());
        simulate(port, evaluator.token()).expectStatus().isOk();
    }

    @Test
    void withoutBothValuesThereIsNoEvaluator() {
        seeder("", "").run(null);
        seeder(EMAIL, "").run(null);
        seeder("", PASSWORD).run(null);

        assertThat(admins()).containsExactly(ADMIN_EMAIL);
        loginAsAdmin();
    }

    @Test
    void theEvaluatorCannotReplaceTheRealAdmin() {
        seeder(" " + ADMIN_EMAIL.toUpperCase() + " ", PASSWORD).run(null);

        assertThat(admins()).containsExactly(ADMIN_EMAIL);
        loginAsAdmin(); // Still with the password of the real admin.
    }

    @Test
    void instancesThatStartTogetherMakeOneAccount() throws Exception {
        try (ExecutorService instances = Executors.newFixedThreadPool(8)) {
            List<Future<?>> starts = IntStream.range(0, 8)
                    .<Future<?>>mapToObj(i -> instances.submit(() -> seeder(EMAIL, PASSWORD).run(null)))
                    .toList();
            for (Future<?> start : starts) {
                start.get(); // Throws if one of them failed.
            }
        }
        assertThat(admins()).containsExactlyInAnyOrder(ADMIN_EMAIL, EMAIL);
        loginAsEvaluator();
    }

    @Test
    void bothInstancesTogetherAllow30SimulateCallsAMinute() {
        seeder(EMAIL, PASSWORD).run(null);
        String token = loginAsEvaluator().token();
        try (ConfigurableApplicationContext other = startSecondInstance()) {
            int otherPort = Integer.parseInt(other.getEnvironment().getProperty("local.server.port"));
            for (int i = 0; i < 30; i++) {
                simulate(i % 2 == 0 ? port : otherPort, token).expectStatus().isOk();
            }
            for (int instance : List.of(port, otherPort)) {
                simulate(instance, token)
                        .expectStatus().isEqualTo(429)
                        .expectHeader().exists("Retry-After")
                        .expectBody().jsonPath("$.error").isEqualTo("RATE_LIMITED");
            }
        }
        // The limit is for each admin alone.
        simulate(port, loginAsAdmin().token()).expectStatus().isOk();
    }

    /** If somebody adds an endpoint that changes something, this fails, and its access rule must be thought about. */
    @Test
    void simulateIsTheOnlyThingThatAFanCannotDo() {
        Set<String> changing = new TreeSet<>();
        endpoints.getHandlerMethods().keySet().forEach(mapping -> {
            Set<RequestMethod> methods = mapping.getMethodsCondition().getMethods();
            if (!methods.equals(Set.of(RequestMethod.GET))) {
                mapping.getPatternValues().stream().filter(path -> path.startsWith("/api"))
                        .forEach(path -> changing.add(methods + " " + path));
            }
        });
        assertThat(changing).containsExactlyInAnyOrder(
                "[POST] /api/auth/signup",
                "[POST] /api/auth/login",
                "[POST] /api/matches/{id}/predictions",
                "[POST] /api/matches/{id}/chat",
                "[POST] /api/matches/{id}/ask",
                "[POST] /api/matches/{id}/simulate");

        // A fan is refused only at simulate. 400 means: let in, but the empty body is wrong.
        String fan = signup("only-simulate@example.com").token();
        for (String path : List.of("predictions", "chat", "ask")) {
            call(port, path, fan).expectStatus().isBadRequest();
        }
        call(port, "simulate", fan).expectStatus().isForbidden();
    }

    private AdminSeeder seeder(String evaluatorEmail, String evaluatorPassword) {
        return new AdminSeeder(jdbc, passwordEncoder, ADMIN_EMAIL, ADMIN_PASSWORD, evaluatorEmail, evaluatorPassword);
    }

    private List<String> admins() {
        return jdbc.queryForList("SELECT email FROM users WHERE role = 'admin'", String.class);
    }

    private AuthResponse loginAsEvaluator() {
        return post("/api/auth/login", Map.of("email", EMAIL, "password", PASSWORD))
                .expectStatus().isOk()
                .expectBody(AuthResponse.class).returnResult().getResponseBody();
    }

    private RestTestClient.ResponseSpec simulate(int instance, String token) {
        return call(instance, "simulate", token);
    }

    private RestTestClient.ResponseSpec call(int instance, String path, String token) {
        return http.post().uri("http://localhost:" + instance + "/api/matches/sandbox/" + path)
                .header("Authorization", "Bearer " + token)
                .header("Content-Type", "application/json").body("{}").exchange();
    }
}
