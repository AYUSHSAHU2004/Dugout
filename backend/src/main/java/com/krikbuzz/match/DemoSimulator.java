package com.krikbuzz.match;

import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Keeps the demo match going forever. */
@Component
public class DemoSimulator {

    private static final Logger log = LoggerFactory.getLogger(DemoSimulator.class);
    private static final String DEMO = "demo";

    private final MatchService matchService;
    private final SimLease lease;

    public DemoSimulator(MatchService matchService, SimLease lease) {
        this.matchService = matchService;
        this.lease = lease;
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

    // Spring stops the scheduled ticks before it calls this.
    @PreDestroy
    void releaseLease() {
        lease.release(DEMO);
    }
}
