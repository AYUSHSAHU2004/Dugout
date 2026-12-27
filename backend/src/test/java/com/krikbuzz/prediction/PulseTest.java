package com.krikbuzz.prediction;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.shared.RedisGuard;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.test.web.servlet.client.RestTestClient;

/** GET /predictions/pulse: how the fans picked, but only after the over has locked. */
class PulseTest extends SandboxTest {

    @Autowired
    StringRedisTemplate redis;

    @Autowired
    RedisGuard guard;

    @Test
    void hiddenUntilTheFirstBallAndExactAfterIt() {
        int run = state().run() + 1;
        addPicks(run, 1, 1, 3, 2, 1);
        bowl(DOT);
        // The picks for over 2 are there, but over 2 can still be picked.
        addPicks(run, 1, 2, 1, 0, 4);
        expectNotLocked(1, 2);

        assertThat(pulse(1, 1)).isEqualTo(new Pulse(run, 1, 1, 6, Map.of("0-5", 3, "6-10", 2, "11+", 1)));

        bowl(DOT, DOT, DOT, DOT, DOT);
        expectNotLocked(1, 2);
        // Even a wide starts the over.
        bowl(WIDE);
        assertThat(pulse(1, 2)).isEqualTo(new Pulse(run, 1, 2, 5, Map.of("0-5", 1, "6-10", 0, "11+", 4)));
    }

    @Test
    void anOpenOverIsNotToldThroughTheErrorEither() {
        bowl(DOT);
        addPicks(state().run(), 1, 2, 0, 7, 0);
        String body = get("innings=1&over=2").expectStatus().isEqualTo(409)
                .expectBody(String.class).returnResult().getResponseBody();
        assertThat(body).contains("OVER_NOT_LOCKED").doesNotContain("7", "picks", "fans\"");
    }

    @Test
    void onlyCountsAndNoNames() {
        predict(newFan("private"), 1, 1, "0-5").expectStatus().isCreated();
        bowl(DOT);
        get("innings=1&over=1").expectStatus().isOk().expectBody()
                .jsonPath("$.length()").isEqualTo(5)
                .jsonPath("$.run").isEqualTo(state().run())
                .jsonPath("$.innings").isEqualTo(1)
                .jsonPath("$.over").isEqualTo(1)
                .jsonPath("$.fans").isEqualTo(1)
                .jsonPath("$.picks.length()").isEqualTo(3)
                .jsonPath("$.picks['0-5']").isEqualTo(1)
                .jsonPath("$.picks['6-10']").isEqualTo(0)
                .jsonPath("$.picks['11+']").isEqualTo(0);
    }

    @Test
    void anOverWithoutPicksHasThreeZeros() {
        bowl(DOT);
        assertThat(pulse(1, 1)).isEqualTo(new Pulse(state().run(), 1, 1, 0, Map.of("0-5", 0, "6-10", 0, "11+", 0)));
    }

    @Test
    void theSameOverOfBothInningsIsCountedAlone() {
        int run = state().run() + 1;
        addPicks(run, 1, 1, 1, 0, 0);
        addPicks(run, 2, 1, 0, 2, 0);
        for (int i = 0; i < 10; i++) {
            bowlWicket();
        }
        assertThat(state().innings()).isEqualTo(2);
        expectNotLocked(2, 1);

        bowl(DOT);

        assertThat(pulse(1, 1).picks()).isEqualTo(Map.of("0-5", 1, "6-10", 0, "11+", 0));
        assertThat(pulse(2, 1).picks()).isEqualTo(Map.of("0-5", 0, "6-10", 2, "11+", 0));
    }

    @Test
    void theSameOverInTheNextRunBeginsAgain() {
        int run = state().run() + 1;
        addPicks(run, 1, 1, 2, 0, 0);
        addPicks(run, 1, 2, 2, 0, 0);
        bowlOver(0);
        bowl(DOT);
        assertThat(pulse(1, 1).fans()).isEqualTo(2);
        assertThat(pulse(1, 2).fans()).isEqualTo(2);
        finishRun();

        // The match is over, and over 1 of the next run is open. The answer is still about this run.
        addPicks(run + 1, 1, 1, 0, 0, 3);
        assertThat(pulse(1, 1)).isEqualTo(new Pulse(run, 1, 1, 2, Map.of("0-5", 2, "6-10", 0, "11+", 0)));

        bowl(DOT);
        assertThat(pulse(1, 1)).isEqualTo(new Pulse(run + 1, 1, 1, 3, Map.of("0-5", 0, "6-10", 0, "11+", 3)));
        expectNotLocked(1, 2);
    }

    @Test
    void rememberedInRedisForFiveMinutes() {
        int run = state().run() + 1;
        addPicks(run, 1, 1, 1, 1, 0);
        bowl(DOT);
        Pulse first = pulse(1, 1);
        assertThat(redis.getExpire("pulse:sandbox:" + run + ":1:1")).isBetween(290L, 300L);

        // Deleted behind its back, so the same answer can only come from Redis.
        jdbc.update("DELETE FROM predictions");
        assertThat(pulse(1, 1)).isEqualTo(first);
    }

    @Test
    void withoutRedisTheDatabaseAnswers() throws InterruptedException {
        int run = state().run() + 1;
        addPicks(run, 1, 1, 0, 1, 2);
        bowl(DOT);
        freezeRedis();
        try {
            assertThat(pulse(1, 1).picks()).isEqualTo(Map.of("0-5", 0, "6-10", 1, "11+", 2));
        } finally {
            unfreezeRedis();
            // The other tests need Redis, and it is tried again only a few seconds later.
            while (!guard.run(() -> true, () -> false)) {
                Thread.sleep(200);
            }
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "innings=1", "over=1", "innings=0&over=1", "innings=3&over=1", "innings=1&over=0",
            "innings=1&over=21", "innings=1&over=-1", "innings=one&over=1", "innings=1&over=1.5", "innings=1&over=",
            "innings=1&over=99999999999"})
    void badInputIs400(String query) {
        get(query).expectStatus().isBadRequest().expectBody().jsonPath("$.error").isEqualTo("INVALID_INPUT");
    }

    @Test
    void unknownMatchIs404() {
        http.get().uri("/api/matches/nope/predictions/pulse?innings=1&over=1").exchange().expectStatus().isNotFound()
                .expectBody().jsonPath("$.error").isEqualTo("MATCH_NOT_FOUND");
    }

    /** One new fan for each pick. */
    private void addPicks(int run, int innings, int over, int low, int middle, int high) {
        addPicks(run, innings, over, "0-5", low);
        addPicks(run, innings, over, "6-10", middle);
        addPicks(run, innings, over, "11+", high);
    }

    private void addPicks(int run, int innings, int over, String bucket, int count) {
        List<Long> users = createUsers(count);
        users.forEach(user -> predictions.insert(user, SANDBOX, run, innings, over, bucket));
    }

    /** Without a token, because everybody may read it. */
    private RestTestClient.ResponseSpec get(String query) {
        return http.get().uri("/api/matches/sandbox/predictions/pulse?" + query).exchange();
    }

    private Pulse pulse(int innings, int over) {
        return get("innings=" + innings + "&over=" + over).expectStatus().isOk()
                .expectBody(Pulse.class).returnResult().getResponseBody();
    }

    private void expectNotLocked(int innings, int over) {
        get("innings=" + innings + "&over=" + over).expectStatus().isEqualTo(409)
                .expectBody().jsonPath("$.error").isEqualTo("OVER_NOT_LOCKED");
    }
}
