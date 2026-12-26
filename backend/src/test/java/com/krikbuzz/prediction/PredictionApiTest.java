package com.krikbuzz.prediction;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;

/** Who may predict what, and when. */
class PredictionApiTest extends SandboxTest {

    @Test
    void acceptedBeforeTheOverAndStillThereAfterwards() {
        int run = state().run() + 1;
        String fan = newFan("early");

        Prediction saved = predict(fan, 1, 1, "6-10").expectStatus().isCreated()
                .expectBody(Prediction.class).returnResult().getResponseBody();

        assertThat(saved).isEqualTo(new Prediction(saved.id(), SANDBOX, run, 1, 1, "6-10", "open", null, null,
                saved.createdAt()));
        assertThat(saved.createdAt()).isNotNull();
        assertThat(mine(fan)).isEqualTo(new MyPredictions(List.of(saved), 0, 0, 0));
        assertThat(mine(newFan("other")).predictions()).isEmpty();
    }

    @Test
    void anyLaterOverIsAccepted() {
        String fan = newFan("planner");
        bowl(DOT);
        predict(fan, 1, 2, "0-5").expectStatus().isCreated();
        predict(fan, 1, 20, "0-5").expectStatus().isCreated();
        predict(fan, 2, 13, "0-5").expectStatus().isCreated();
    }

    @Test
    void lockedAfterTheFirstBall() {
        bowl(DOT);
        expectLocked(predict(newFan("late"), 1, 1, "0-5"));
        bowlOver(0);
        expectLocked(predict(newFan("later"), 1, 1, "0-5"));
        assertThat(countPredictions()).isZero();
    }

    @Test
    void lockedAfterAWide() {
        bowl(WIDE);
        expectLocked(predict(newFan("wide"), 1, 1, "0-5"));

        bowl(DOT, DOT, DOT, DOT, DOT, DOT);
        predict(newFan("open"), 1, 2, "0-5").expectStatus().isCreated();
        bowl(WIDE);
        expectLocked(predict(newFan("wide"), 1, 2, "0-5"));
    }

    @Test
    void overOneOfTheNextRunOpensInTheLastOver() {
        String fan = newFan("looper");
        // All of innings 1, 19 overs of innings 2, and the first ball of the last over.
        for (int i = 0; i < 120 + 6 * 19 + 1; i++) {
            bowl(DOT);
        }
        int run = state().run();
        assertThat(state().currentOver()).isEqualTo(20);

        Prediction next = predict(fan, 1, 1, "0-5").expectStatus().isCreated()
                .expectBody(Prediction.class).returnResult().getResponseBody();
        assertThat(next.run()).isEqualTo(run + 1);
        expectLocked(predict(fan, 1, 2, "0-5"));

        // The end of this run does not touch it. Over 1 of the next run scores it.
        bowlOver(0);
        assertThat(state().run()).isEqualTo(run + 1);
        assertThat(mine(fan).predictions().getFirst().status()).isEqualTo("open");
        bowl(DOT, DOT, DOT, DOT, DOT);
        assertThat(mine(fan).predictions().getFirst().points()).isEqualTo(10);
    }

    @Test
    void theSameOverInTheNextRunIsANewPrediction() {
        String fan = newFan("again");
        predict(fan, 1, 1, "0-5").expectStatus().isCreated();
        bowl(DOT);
        finishRun();

        predict(fan, 1, 1, "11+").expectStatus().isCreated();

        List<Prediction> all = mine(fan).predictions();
        assertThat(all).hasSize(2);
        assertThat(all.get(0).run()).isEqualTo(all.get(1).run() + 1);
    }

    @ParameterizedTest
    @ValueSource(strings = {"0-5", "11+"})
    void aSecondPredictionIsRefusedAndTheFirstOneStays(String second) {
        String fan = newFan("twice");
        predict(fan, 1, 1, "0-5").expectStatus().isCreated();

        predict(fan, 1, 1, second).expectStatus().isEqualTo(409)
                .expectBody().jsonPath("$.error").isEqualTo("ALREADY_PREDICTED");

        assertThat(mine(fan).predictions()).extracting(Prediction::bucket).containsExactly("0-5");
    }

    static Stream<Arguments> badInputs() {
        return Stream.of(
                Arguments.of(0, 1, "0-5"), Arguments.of(3, 1, "0-5"), Arguments.of(-1, 1, "0-5"),
                Arguments.of(1, 0, "0-5"), Arguments.of(1, 21, "0-5"), Arguments.of(1, 99999999999L, "0-5"),
                Arguments.of("1", 1, "0-5"), Arguments.of(1, "1", "0-5"), Arguments.of(1, 1.5, "0-5"),
                Arguments.of(true, 1, "0-5"), Arguments.of(1, List.of(1), "0-5"),
                Arguments.of(1, 1, "5-6"), Arguments.of(1, 1, ""), Arguments.of(1, 1, " 0-5"),
                Arguments.of(1, 1, 5), Arguments.of(1, 1, Map.of()));
    }

    @ParameterizedTest
    @MethodSource("badInputs")
    void badInputReturns400(Object innings, Object over, Object bucket) {
        predict(loginAsAdmin().token(), innings, over, bucket).expectStatus().isBadRequest()
                .expectBody().jsonPath("$.error").isEqualTo("INVALID_INPUT");
        assertThat(countPredictions()).isZero();
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "null", "[]", "{}", "{\"innings\":1,\"over\":1}", "{\"innings\":null,\"over\":1,\"bucket\":\"0-5\"}", "{oops"})
    void incompleteBodyReturns400(String body) {
        http.post().uri("/api/matches/sandbox/predictions")
                .header("Authorization", "Bearer " + loginAsAdmin().token())
                .contentType(MediaType.APPLICATION_JSON).body(body).exchange()
                .expectStatus().isBadRequest().expectBody().jsonPath("$.error").isEqualTo("INVALID_INPUT");
    }

    @Test
    void withoutAValidTokenItIs401() {
        Map<String, Object> body = Map.of("innings", 1, "over", 1, "bucket", "0-5");
        post("/api/matches/sandbox/predictions", body).expectStatus().isUnauthorized()
                .expectBody().jsonPath("$.error").isEqualTo("UNAUTHORIZED");
        predict("rubbish", 1, 1, "0-5").expectStatus().isUnauthorized();
        http.get().uri("/api/matches/sandbox/predictions/me").exchange().expectStatus().isUnauthorized();
    }

    @Test
    void aTokenOfADeletedAccountIs401() {
        var fan = signup("deleted-" + System.nanoTime() + "@example.com");
        jdbc.update("DELETE FROM users WHERE id = ?", fan.user().id());
        predict(fan.token(), 1, 1, "0-5").expectStatus().isUnauthorized();
    }

    @Test
    void unknownMatchIs404() {
        String token = loginAsAdmin().token();
        http.post().uri("/api/matches/nope/predictions").header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("innings", 1, "over", 1, "bucket", "0-5")).exchange().expectStatus().isNotFound()
                .expectBody().jsonPath("$.error").isEqualTo("MATCH_NOT_FOUND");
        http.get().uri("/api/matches/nope/predictions/me").header("Authorization", "Bearer " + token).exchange()
                .expectStatus().isNotFound();
        http.get().uri("/api/matches/nope/leaderboard").exchange().expectStatus().isNotFound();
    }

    private int countPredictions() {
        return jdbc.queryForObject("SELECT count(*) FROM predictions", Integer.class);
    }
}
