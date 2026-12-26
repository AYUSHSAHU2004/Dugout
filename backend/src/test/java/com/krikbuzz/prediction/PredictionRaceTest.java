package com.krikbuzz.prediction;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.match.MatchService;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Phase;
import com.krikbuzz.web.ApiException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import tools.jackson.databind.json.JsonMapper;

/** Things that happen at the same moment. */
class PredictionRaceTest extends SandboxTest {

    @Autowired
    MatchService matchService;

    @Autowired
    PredictionService service;

    @Autowired
    JsonMapper json;

    @Test
    void ofTwentyIdenticalRequestsExactlyOneIsSaved() throws Exception {
        String fan = newFan("impatient");
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Integer>> requests = new ArrayList<>();
        try (ExecutorService threads = Executors.newFixedThreadPool(20)) {
            for (int i = 0; i < 20; i++) {
                requests.add(threads.submit(() -> {
                    start.await();
                    return predict(fan, 1, 1, "0-5").returnResult().getStatus().value();
                }));
            }
            start.countDown();
        }

        List<Integer> statuses = new ArrayList<>();
        for (Future<Integer> request : requests) {
            statuses.add(request.get());
        }
        assertThat(statuses).filteredOn(status -> status == 201).hasSize(1);
        assertThat(statuses).filteredOn(status -> status == 409).hasSize(19);
        assertThat(mine(fan).predictions()).hasSize(1);
    }

    /**
     * Both rows get their time from the database while their transaction holds its lock on the match.
     * So a saved prediction must always be older than the first ball of its over.
     */
    @Test
    void noPredictionIsSavedForAnOverThatHasStarted100Times() throws Exception {
        int saved = 0;
        int locked = 0;
        try (ExecutorService threads = Executors.newFixedThreadPool(2)) {
            for (int i = 0; i < 100; i++) {
                while (!state().thisOver().isEmpty() && state().phase() == Phase.LIVE) {
                    matchService.advanceBall(SANDBOX);
                }
                MatchState before = state();
                boolean newRun = before.phase() == Phase.COMPLETE;
                int innings = newRun ? 1 : before.innings();
                int over = newRun ? 1 : before.currentOver();
                long lastSeq = matches.find(SANDBOX).lastSeq();
                long user = createUsers(1).getFirst();
                PredictionRequest request = json.readValue(
                        "{\"innings\":" + innings + ",\"over\":" + over + ",\"bucket\":\"0-5\"}", PredictionRequest.class);

                CountDownLatch start = new CountDownLatch(1);
                // One of the two gets a head start of up to 2 ms, so that both orders happen.
                long headStart = TimeUnit.MICROSECONDS.toNanos((i % 41 - 20) * 100L);
                Future<?> ball = threads.submit(() -> {
                    start.await();
                    TimeUnit.NANOSECONDS.sleep(headStart);
                    return matchService.advanceBall(SANDBOX);
                });
                Future<Boolean> prediction = threads.submit(() -> {
                    start.await();
                    TimeUnit.NANOSECONDS.sleep(-headStart);
                    return isSaved(user, request);
                });
                start.countDown();
                ball.get();

                if (prediction.get()) {
                    saved++;
                    Boolean olderThanTheBall = jdbc.queryForObject("""
                            SELECT p.created_at < b.created_at FROM predictions p JOIN balls b
                              ON b.match_id = p.match_id AND b.run = p.run AND b.innings = p.innings AND b.over_no = p.over_no
                            WHERE p.user_id = ? AND b.seq = ?
                            """, Boolean.class, user, lastSeq + 1);
                    assertThat(olderThanTheBall).as("round %d", i).isTrue();
                } else {
                    locked++;
                    assertThat(predictions.findMine(user, SANDBOX).predictions()).isEmpty();
                }
            }
        }
        System.out.printf("Race: %d predictions were first and saved, %d balls were first%n", saved, locked);
        assertThat(saved).isPositive();
        assertThat(locked).isPositive();
    }

    /** While some fans hold the shared lock, more keep coming. The ball must still get its turn. */
    @Test
    void aCrowdOfPredictionsDoesNotHoldUpTheBall() throws Exception {
        List<Long> users = createUsers(30);
        PredictionRequest request = json.readValue(
                "{\"innings\":2,\"over\":20,\"bucket\":\"0-5\"}", PredictionRequest.class);
        bowl(DOT);
        AtomicBoolean running = new AtomicBoolean(true);
        long slowest = 0;
        ExecutorService threads = Executors.newFixedThreadPool(30);
        try {
            for (long user : users) {
                threads.execute(() -> {
                    while (running.get()) {
                        try {
                            service.predict(SANDBOX, user, request);
                        } catch (ApiException e) {
                            // From the second time on it is refused, but it needs the lock all the same.
                            assertThat(e.getCode()).isEqualTo("ALREADY_PREDICTED");
                        }
                    }
                });
            }
            Thread.sleep(500);
            for (int i = 0; i < 20; i++) {
                long start = System.nanoTime();
                bowl(DOT);
                slowest = Math.max(slowest, System.nanoTime() - start);
            }
        } finally {
            running.set(false);
            threads.close();
        }
        System.out.printf("Crowd: the slowest of 20 balls took %d ms%n", slowest / 1_000_000);
        assertThat(slowest).isLessThan(500_000_000L);
    }

    private boolean isSaved(long user, PredictionRequest request) {
        try {
            service.predict(SANDBOX, user, request);
            return true;
        } catch (ApiException e) {
            assertThat(e.getCode()).isEqualTo("PREDICTION_LOCKED");
            return false;
        }
    }
}
