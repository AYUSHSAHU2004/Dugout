package com.krikbuzz.prediction;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import com.krikbuzz.scoring.Delivery;
import com.krikbuzz.scoring.ExtraType;
import com.krikbuzz.scoring.Phase;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** What a prediction is worth once its over has ended. */
class ScoringTest extends SandboxTest {

    @ParameterizedTest
    @CsvSource({
            "0,  10, 3,  0",
            "5,  10, 3,  0",
            "6,  3,  10, 3",
            "10, 3,  10, 3",
            "11, 0,  3,  10",
            "36, 0,  3,  10"})
    void pointsForEachBucket(int overRuns, int low, int middle, int high) {
        List<Long> users = createUsers(3);
        int run = state().run() + 1;
        for (int i = 0; i < 3; i++) {
            predictions.insert(users.get(i), SANDBOX, run, 1, 1, PredictionRules.BUCKETS.get(i));
        }

        bowlOver(overRuns);

        assertThat(users).extracting(this::only)
                .extracting(Prediction::status, Prediction::points, Prediction::overRuns)
                .containsExactly(tuple("scored", low, overRuns), tuple("scored", middle, overRuns),
                        tuple("scored", high, overRuns));
    }

    @Test
    void allExtrasCount() {
        long user = predictFirstOver("11+");
        // 1 wide + 5 wides + a no-ball hit for 1 + 2 byes + 1 leg bye + 1 off the bat = 12, of which the bat made 2.
        bowl(WIDE, new Delivery(0, 5, ExtraType.WIDE, null), new Delivery(1, 1, ExtraType.NOBALL, null),
                new Delivery(0, 2, ExtraType.BYE, null), new Delivery(0, 1, ExtraType.LEGBYE, null), runs(1),
                DOT, DOT);
        assertThat(only(user).status()).as("only 5 legal balls so far").isEqualTo("open");
        bowl(DOT);

        assertThat(only(user)).extracting(Prediction::points, Prediction::overRuns).containsExactly(10, 12);
    }

    @Test
    void onlyTheOverThatEndedIsScored() {
        long user = predictFirstOver("0-5");
        predictions.insert(user, SANDBOX, state().run() + 1, 1, 2, "0-5");
        predictions.insert(user, SANDBOX, state().run() + 1, 2, 1, "0-5");
        predictions.insert(user, SANDBOX, state().run() + 2, 1, 1, "0-5");

        bowlOver(0);

        assertThat(predictions.findMine(user, SANDBOX).predictions()).extracting(Prediction::status)
                .containsExactly("open", "open", "open", "scored");
    }

    @Test
    void allOutInTheMiddleOfAnOver() {
        List<Long> users = createUsers(4);
        int run = state().run() + 1;
        predictions.insert(users.get(0), SANDBOX, run, 1, 2, "6-10");
        predictions.insert(users.get(1), SANDBOX, run, 1, 3, "0-5");
        predictions.insert(users.get(2), SANDBOX, run, 1, 20, "0-5");
        predictions.insert(users.get(3), SANDBOX, run, 2, 1, "0-5");

        // Six wickets in over 1. Over 2 brings 7 runs and ends after 5 balls with the tenth wicket.
        for (int i = 0; i < 6; i++) {
            bowlWicket();
        }
        bowl(runs(6), WIDE);
        for (int i = 0; i < 4; i++) {
            bowlWicket();
        }

        assertThat(state().innings()).isEqualTo(2);
        assertThat(users).extracting(this::only)
                .extracting(Prediction::status, Prediction::points, Prediction::overRuns)
                .containsExactly(tuple("scored", 10, 7), tuple("void", 0, null), tuple("void", 0, null),
                        tuple("open", null, null));

        // A void prediction does not count as played, so these fans are not on the leaderboard.
        assertThat(predictions.findMine(users.get(1), SANDBOX).played()).isZero();
        assertThat(predictions.leaderboard(SANDBOX, users.get(1)).me()).isNull();
        assertThat(predictions.leaderboard(SANDBOX, null).leaderboard()).extracting(LeaderboardRow::userId)
                .containsExactly(users.get(0));
    }

    @Test
    void chaseFinishedInTheMiddleOfAnOver() {
        List<Long> users = createUsers(2);
        int run = state().run() + 1;
        predictions.insert(users.get(0), SANDBOX, run, 2, 1, "6-10");
        predictions.insert(users.get(1), SANDBOX, run, 2, 2, "0-5");
        for (int i = 0; i < 10; i++) {
            bowlWicket();
        }
        assertThat(state().target()).isEqualTo(1);

        bowl(DOT, runs(6));

        assertThat(state().phase()).isEqualTo(Phase.COMPLETE);
        assertThat(users).extracting(this::only).extracting(Prediction::status, Prediction::points)
                .containsExactly(tuple("scored", 10), tuple("void", 0));
    }

    @Test
    void aChaseWonOnTheFirstBallOfAnOverScoresThatOver() {
        List<Long> users = createUsers(1);
        predictions.insert(users.getFirst(), SANDBOX, state().run() + 1, 2, 1, "0-5");
        for (int i = 0; i < 10; i++) {
            bowlWicket();
        }
        bowl(runs(1));
        assertThat(only(users.getFirst())).extracting(Prediction::points, Prediction::overRuns).containsExactly(10, 1);
    }

    @Test
    void scoringTwiceChangesNothing() {
        long user = predictFirstOver("0-5");
        predictions.insert(user, SANDBOX, state().run() + 1, 1, 20, "0-5");
        bowlOver(3);
        int run = state().run();
        Prediction scored = predictions.findMine(user, SANDBOX).predictions().getLast();
        assertThat(scored.points()).isEqualTo(10);

        assertThat(predictions.scoreOver(SANDBOX, run, 1, 1, 30, "11+")).isZero();
        assertThat(predictions.voidOversAfter(SANDBOX, run, 1, 0)).as("only over 20 was open").isEqualTo(1);

        assertThat(predictions.findMine(user, SANDBOX).predictions().getLast()).isEqualTo(scored);
        assertThat(predictions.findMine(user, SANDBOX).points()).isEqualTo(10);
    }

    @Test
    void aThousandPredictionsDoNotDelayTheBall() {
        int run = state().run() + 1;
        for (long user : createUsers(1000)) {
            predictions.insert(user, SANDBOX, run, 1, 1, "0-5");
        }
        bowl(DOT, DOT, DOT, DOT);
        long start = System.nanoTime();
        bowl(DOT);
        long normalBall = System.nanoTime() - start;
        start = System.nanoTime();
        bowl(DOT);
        long scoringBall = System.nanoTime() - start;

        System.out.printf("advanceBall: normal %d ms, with 1000 predictions to score %d ms%n",
                normalBall / 1_000_000, scoringBall / 1_000_000);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM predictions WHERE points = 10", Integer.class))
                .isEqualTo(1000);
        // Far below the 500 ms between a ball and its limit, with room for a slow CI machine.
        assertThat(scoringBall).isLessThan(500_000_000L);
    }

    private long predictFirstOver(String bucket) {
        long user = createUsers(1).getFirst();
        predictions.insert(user, SANDBOX, state().run() + 1, 1, 1, bucket);
        return user;
    }

    /** The only prediction of this user. */
    private Prediction only(long user) {
        List<Prediction> all = predictions.findMine(user, SANDBOX).predictions();
        assertThat(all).hasSize(1);
        return all.getFirst();
    }
}
