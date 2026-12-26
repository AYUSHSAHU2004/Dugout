package com.krikbuzz.prediction;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import com.krikbuzz.auth.AuthResponse;
import java.util.List;
import org.junit.jupiter.api.Test;

class LeaderboardTest extends SandboxTest {

    @Test
    void orderIsPointsThenExactHitsThenTheEarliestFirstPrediction() {
        List<Long> users = createUsers(5);
        // Users 0, 3 and 2 all get 30 points: user 0 from ten near misses, the others from three exact hits.
        for (int over = 1; over <= 10; over++) {
            addScored(users.get(0), over, 3);
        }
        addScored(users.get(3), 5, 10);
        for (int over = 1; over <= 3; over++) {
            addScored(users.get(2), over, 10);
        }
        addScored(users.get(3), 6, 10);
        addScored(users.get(3), 7, 10);
        addScored(users.get(4), 1, 0);
        for (int over = 1; over <= 4; over++) {
            addScored(users.get(1), over, 10);
        }

        // User 3 made the first prediction before user 2, and finished later.
        assertThat(predictions.leaderboard(SANDBOX, null).leaderboard())
                .extracting(LeaderboardRow::rank, LeaderboardRow::userId, LeaderboardRow::points,
                        LeaderboardRow::exact, LeaderboardRow::played)
                .containsExactly(
                        tuple(1, users.get(1), 40, 4, 4),
                        tuple(2, users.get(3), 30, 3, 3),
                        tuple(3, users.get(2), 30, 3, 3),
                        tuple(4, users.get(0), 30, 0, 10),
                        tuple(5, users.get(4), 0, 0, 1));
    }

    @Test
    void pointsAddUpAcrossRuns() {
        AuthResponse fan = signup("loyal-" + System.nanoTime() + "@example.com");
        predict(fan.token(), 1, 1, "0-5").expectStatus().isCreated();
        bowlOver(0);
        finishRun();
        predict(fan.token(), 1, 1, "6-10").expectStatus().isCreated();
        bowlOver(0);

        assertThat(predictions.leaderboard(SANDBOX, null).leaderboard())
                .containsExactly(new LeaderboardRow(1, fan.user().id(), "Test Fan", 13, 1, 2));
        assertThat(mine(fan.token())).extracting(MyPredictions::points, MyPredictions::exact, MyPredictions::played)
                .containsExactly(13, 1, 2);
    }

    @Test
    void meIsReturnedEvenOutsideTheTop50ButOnlyWithAToken() {
        for (long user : createUsers(55)) {
            addScored(user, 1, 10);
        }
        AuthResponse last = signup("last-" + System.nanoTime() + "@example.com");
        addScored(last.user().id(), 1, 0);

        Leaderboard withToken = http.get().uri("/api/matches/sandbox/leaderboard")
                .header("Authorization", "Bearer " + last.token()).exchange().expectStatus().isOk()
                .expectBody(Leaderboard.class).returnResult().getResponseBody();
        assertThat(withToken.leaderboard()).hasSize(50).extracting(LeaderboardRow::userId)
                .doesNotContain(last.user().id());
        assertThat(withToken.me()).isEqualTo(new LeaderboardRow(56, last.user().id(), "Test Fan", 0, 0, 1));

        http.get().uri("/api/matches/sandbox/leaderboard").exchange().expectStatus().isOk().expectBody()
                .jsonPath("$.length()").isEqualTo(1)
                .jsonPath("$.leaderboard.length()").isEqualTo(50)
                .jsonPath("$.leaderboard[0].keys()").value(keys -> assertThat((Iterable<?>) keys).map(Object::toString)
                        .containsExactlyInAnyOrder("rank", "userId", "name", "points", "exact", "played"));
    }

    @Test
    void emptyLeaderboardAndNoEmails() {
        http.get().uri("/api/matches/sandbox/leaderboard").exchange().expectStatus().isOk()
                .expectBody().json("{\"leaderboard\":[]}");

        AuthResponse fan = signup("secret-" + System.nanoTime() + "@example.com");
        String saved = predict(fan.token(), 1, 1, "0-5").expectStatus().isCreated()
                .expectBody(String.class).returnResult().getResponseBody();
        bowlOver(0);
        for (String path : List.of("leaderboard", "predictions/me")) {
            String body = http.get().uri("/api/matches/sandbox/" + path)
                    .header("Authorization", "Bearer " + fan.token()).exchange().expectStatus().isOk()
                    .expectBody(String.class).returnResult().getResponseBody();
            assertThat(body).contains("\"exact\":1").doesNotContain("@", "email");
        }
        assertThat(saved).doesNotContain("@", "email");
    }

    /** Ids and times rise with every call, so the order of the calls is the order of the first predictions. */
    private void addScored(long user, int over, int points) {
        predictions.insert(user, SANDBOX, 1, 1, over, "0-5");
        jdbc.update("UPDATE predictions SET status = 'scored', points = ? WHERE user_id = ? AND over_no = ?",
                points, user, over);
    }
}
