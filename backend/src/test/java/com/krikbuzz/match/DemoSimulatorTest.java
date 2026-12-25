package com.krikbuzz.match;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.IntegrationTest;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/** Each new SimLease stands for another app instance. */
class DemoSimulatorTest extends IntegrationTest {

    @Autowired
    MatchService matchService;

    @Autowired
    MatchStore store;

    @Autowired
    JdbcTemplate jdbc;

    @BeforeEach
    void waitForTheFirstDemoBallAndFreeTheLease() throws InterruptedException {
        // The app's own simulator bowls one ball at startup. Let it finish first.
        for (int i = 0; i < 100 && store.find("demo").lastSeq() == 0; i++) {
            Thread.sleep(50);
        }
        jdbc.update("DELETE FROM sim_lease");
    }

    @Test
    void onlyOneInstanceHoldsTheLease() {
        SimLease first = new SimLease(jdbc);
        SimLease second = new SimLease(jdbc);

        assertThat(first.takeOrRenew("demo")).isTrue();
        assertThat(second.takeOrRenew("demo")).isFalse();
        assertThat(first.takeOrRenew("demo")).isTrue();
        assertThat(jdbc.queryForObject("SELECT expires_at > now() + interval '4 seconds' FROM sim_lease", Boolean.class))
                .isTrue();
    }

    @Test
    void anotherInstanceTakesOverAfterExpiryOrRelease() {
        SimLease first = new SimLease(jdbc);
        SimLease second = new SimLease(jdbc);

        // As if the first instance crashed 6 seconds ago.
        first.takeOrRenew("demo");
        jdbc.update("UPDATE sim_lease SET expires_at = now() - interval '1 second'");
        assertThat(second.takeOrRenew("demo")).isTrue();
        assertThat(first.takeOrRenew("demo")).isFalse();

        // Releasing somebody else's lease does nothing.
        first.release("demo");
        assertThat(first.takeOrRenew("demo")).isFalse();

        second.release("demo");
        assertThat(first.takeOrRenew("demo")).isTrue();
    }

    @Test
    void tickBowlsOnlyWithTheLease() {
        DemoSimulator first = new DemoSimulator(matchService, store, new SimLease(jdbc), 3000);
        DemoSimulator second = new DemoSimulator(matchService, store, new SimLease(jdbc), 3000);
        long before = store.find("demo").lastSeq();

        first.tick();
        second.tick();
        first.tick();
        assertThat(store.find("demo").lastSeq()).isEqualTo(before + 2);

        first.releaseLease();
        second.tick();
        assertThat(store.find("demo").lastSeq()).isEqualTo(before + 3);
    }

    @Test
    void failedTickDoesNotStopTheNextOne() {
        DemoSimulator simulator = new DemoSimulator(matchService, store, new SimLease(jdbc), 3000);
        long before = store.find("demo").lastSeq();

        jdbc.execute("ALTER TABLE balls RENAME TO balls_hidden");
        try {
            simulator.tick();
        } finally {
            jdbc.execute("ALTER TABLE balls_hidden RENAME TO balls");
        }
        assertThat(store.find("demo").lastSeq()).isEqualTo(before);

        simulator.tick();
        assertThat(store.find("demo").lastSeq()).isEqualTo(before + 1);
    }

    @Test
    void retentionKeepsTheNewestBallsAndTheWholeCurrentRun() {
        matchService.advanceBall("sandbox");
        long sandboxBalls = countBalls("sandbox");
        DemoSimulator simulator = new DemoSimulator(matchService, store, new SimLease(jdbc), 40);

        // Move to ball 10 of a new run: the newest 40 now reach back into the run before.
        int run = store.find("demo").state().run();
        while (store.find("demo").state().run() == run) {
            matchService.advanceBall("demo");
        }
        advanceDemo(9);
        simulator.deleteOldBalls();
        assertThat(countBalls("demo")).isEqualTo(40);

        // At ball 60 the current run is longer than 40, and all of it stays.
        advanceDemo(50);
        simulator.deleteOldBalls();
        List<Ball> left = store.findBalls("demo", 0, store.find("demo").lastSeq());
        assertThat(left).hasSize(60).allMatch(ball -> ball.run() == run + 1);
        assertThat(store.oldestSeq("demo")).isEqualTo(left.getFirst().seq());

        assertThat(countBalls("sandbox")).isEqualTo(sandboxBalls);
    }

    private void advanceDemo(int balls) {
        for (int i = 0; i < balls; i++) {
            matchService.advanceBall("demo");
        }
    }

    private long countBalls(String matchId) {
        return jdbc.queryForObject("SELECT count(*) FROM balls WHERE match_id = ?", Long.class, matchId);
    }
}
