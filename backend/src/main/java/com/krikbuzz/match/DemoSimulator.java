package com.krikbuzz.match;

import jakarta.annotation.PreDestroy;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Keeps the demo match going forever. */
@Component
public class DemoSimulator {

    private static final Logger log = LoggerFactory.getLogger(DemoSimulator.class);
    private static final String DEMO = "demo";

    private final MatchService matchService;
    private final MatchStore store;
    private final SimLease lease;
    private final int ballsRetained;

    public DemoSimulator(MatchService matchService, MatchStore store, SimLease lease,
                         @Value("${DEMO_BALLS_RETAINED:3000}") int ballsRetained) {
        this.matchService = matchService;
        this.store = store;
        this.lease = lease;
        this.ballsRetained = ballsRetained;
    }

    // Fixed rate measures from start to start, so the time a tick takes is not added to the gap.
    @Scheduled(fixedRateString = "${SIM_INTERVAL_MS:2500}")
    public void tick() {
        try {
            if (lease.takeOrRenew(DEMO)) {
                matchService.advanceBall(DEMO);
            }
        } catch (RuntimeException e) {
            log.error("This tick failed. The next one will try again.", e);
        }
    }

    @Scheduled(fixedRate = 1, timeUnit = TimeUnit.HOURS)
    public void deleteOldBalls() {
        int deleted = store.deleteOldBalls(DEMO, ballsRetained);
        log.info("Deleted {} old demo balls.", deleted);
    }

    // Spring stops the scheduled ticks before it calls this.
    @PreDestroy
    void releaseLease() {
        lease.release(DEMO);
    }
}
