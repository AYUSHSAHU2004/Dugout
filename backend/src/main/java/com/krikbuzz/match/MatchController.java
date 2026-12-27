package com.krikbuzz.match;

import com.krikbuzz.web.ApiException;
import java.util.ArrayList;
import java.util.List;
import org.springframework.http.HttpStatus;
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

    private final MatchStore store;
    private final MatchService matchService;

    public MatchController(MatchStore store, MatchService matchService) {
        this.store = store;
        this.matchService = matchService;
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

    /** SecurityConfig lets only the admin in. */
    @PostMapping("/{id}/simulate")
    public SimulateResponse simulate(@PathVariable String id, @RequestBody(required = false) SimulateRequest request) {
        int count = request == null || request.count() == null ? 1 : request.count();
        if (count < 1 || count > MAX_SIMULATED_BALLS) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_INPUT", "count must be 1 to 36.");
        }
        List<Ball> balls = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            balls.add(matchService.advanceBall(id));
        }
        return new SimulateResponse(balls);
    }
}
