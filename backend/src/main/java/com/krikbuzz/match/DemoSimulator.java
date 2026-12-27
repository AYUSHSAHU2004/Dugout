package com.krikbuzz.match;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.event.ContextClosedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Keeps the demo match going forever. It runs on every app instance, but only the one with the lease bowls.
 *
 * When the next ball is due is read from the last ball in the database, and not from a timer of this instance.
 * So an instance that takes over goes on at the same pace, without a long pause and without a ball too early.
 */
@Component
public class DemoSimulator {

    private static final Logger log = LoggerFactory.getLogger(DemoSimulator.class);
    private static final String DEMO = "demo";
    private static final int LOOK_EVERY_MS = 100;

    private final MatchService matchService;
    private final MatchStore store;
    private final SimLease lease;
    private final long intervalMs;

    private boolean bowling; // Only for the log.
    private boolean stopped;

    public DemoSimulator(MatchService matchService, MatchStore store, SimLease lease,
                         @Value("${SIM_INTERVAL_MS:2500}") long intervalMs) {
        this.matchService = matchService;
        this.store = store;
        this.lease = lease;
        this.intervalMs = intervalMs;
    }

    /**
     * Looks often, because another instance may have bowled the last ball. Usually this is one small query and
     * nothing more. A ball that is due before the next look is bowled now. Otherwise each one would be a bit late.
     */
    @Scheduled(fixedRate = LOOK_EVERY_MS)
    public synchronized void tick() {
        try {
            if (stopped || !store.isBallDue(DEMO, intervalMs - LOOK_EVERY_MS)) {
                return;
            }
            boolean mine = lease.takeOrRenew(DEMO);
            if (mine != bowling) {
                log.info(mine ? "This instance bowls demo now." : "Another instance bowls demo now.");
                bowling = mine;
            }
            if (mine) {
                matchService.advanceBall(DEMO);
            }
        } catch (RuntimeException e) {
            log.error("This tick failed. The next one will try again.", e);
        }
    }

    /**
     * Runs as soon as the app is asked to stop, and not at the end of the shutdown, so that another instance can
     * bowl the next ball. "synchronized" lets a ball that is being bowled finish first.
     */
    @EventListener(ContextClosedEvent.class)
    synchronized void stop() {
        stopped = true;
        lease.release(DEMO);
    }
}
