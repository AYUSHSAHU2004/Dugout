package com.krikbuzz.match;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.IntegrationTest;
import java.time.Duration;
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
        DemoSimulator first = simulator(0);
        DemoSimulator second = simulator(0);
        long before = store.find("demo").lastSeq();

        first.tick();
        second.tick();
        first.tick();
        assertThat(store.find("demo").lastSeq()).isEqualTo(before + 2);

        first.stop();
        first.tick();
        second.tick();
        assertThat(store.find("demo").lastSeq()).isEqualTo(before + 3);
    }

    @Test
    void theOtherInstanceGoesOnAtTheSamePace() throws Exception {
        DemoSimulator first = simulator(500);
        DemoSimulator second = simulator(500);
        jdbc.update("UPDATE balls SET created_at = now() - interval '1 minute' WHERE match_id = 'demo'");
        long before = store.find("demo").lastSeq();

        // Both look every 0.1 seconds, as in the app. After a while, the one that bowls is asked to stop.
        for (int i = 0; i < 40; i++) {
            if (i == 20) {
                first.stop();
            }
            first.tick();
            second.tick();
            Thread.sleep(100);
        }

        List<Ball> balls = store.findBalls("demo", before, Long.MAX_VALUE);
        assertThat(balls).hasSizeBetween(5, 11);
        for (int i = 1; i < balls.size(); i++) {
            assertThat(balls.get(i).seq()).isEqualTo(balls.get(i - 1).seq() + 1);
            assertThat(Duration.between(balls.get(i - 1).ts(), balls.get(i).ts()).toMillis())
                    .isGreaterThanOrEqualTo(400).isLessThan(1500); // Up to one look before the 500 ms.
        }
    }

    @Test
    void failedTickDoesNotStopTheNextOne() {
        DemoSimulator simulator = simulator(0);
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

    private DemoSimulator simulator(long intervalMs) {
        return new DemoSimulator(matchService, store, new SimLease(jdbc), intervalMs);
    }
}
