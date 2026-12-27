package com.krikbuzz.match;

import com.krikbuzz.shared.RateLimiter;
import com.krikbuzz.web.ApiException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/matches")
public class MatchController {

    private static final int MAX_SIMULATED_BALLS = 36;
    private static final int MAX_SIMULATE_CALLS = 30;
    // While Redis is down, each of the two instances counts alone. So half for each.
    private static final int MAX_SIMULATE_CALLS_WITHOUT_REDIS = 15;
    private static final Duration WINDOW = Duration.ofMinutes(1);

    private final MatchStore store;
    private final MatchService matchService;
    private final RateLimiter limiter;

    public MatchController(MatchStore store, MatchService matchService, RateLimiter limiter) {
        this.store = store;
        this.matchService = matchService;
        this.limiter = limiter;
    }

    @GetMapping
    public MatchesResponse matches() {
        return new MatchesResponse(store.findAll().stream().map(MatchSummary::of).toList());
    }

    @GetMapping("/{id}")
    public MatchDetails match(@PathVariable String id) {
        return MatchDetails.of(store.find(id));
    }

    @GetMapping("/{id}/balls")
    public BallsResponse balls(@PathVariable String id, @RequestParam(defaultValue = "0") long since) {
        if (since < 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_INPUT", "since must be 0 or more.");
        }
        // Read the latest seq first and stop there, so that it always matches the last ball in the list.
        long latest = store.find(id).lastSeq();
        // Older balls stay in the database but are not sent. oldestSeq says where the replay begins.
        long beforeReplay = latest - MatchStore.REPLAY_SIZE;
        long oldest = Math.max(store.oldestSeq(id), beforeReplay + 1);
        return new BallsResponse(store.findBalls(id, Math.max(since, beforeReplay), latest), oldest, latest);
    }

    /** SecurityConfig lets only admins in. */
    @PostMapping("/{id}/simulate")
    public SimulateResponse simulate(@PathVariable String id, @AuthenticationPrincipal Long adminId,
                                     @RequestBody(required = false) SimulateRequest request) {
        int count = request == null || request.count() == null ? 1 : request.count();
        if (count < 1 || count > MAX_SIMULATED_BALLS) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_INPUT", "count must be 1 to 36.");
        }
        checkSimulateRate(adminId);
        List<Ball> balls = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            balls.add(matchService.advanceBall(id));
        }
        return new SimulateResponse(balls);
    }

    private void checkSimulateRate(long adminId) {
        long waitMs = limiter.take("simulate:" + adminId, MAX_SIMULATE_CALLS, MAX_SIMULATE_CALLS_WITHOUT_REDIS, WINDOW);
        if (waitMs > 0) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED",
                    "Too many simulate calls. Please wait a moment.", Math.ceilDiv(waitMs, 1000L));
        }
    }
}
