package com.krikbuzz.match;

import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.ScoreEngine;
import com.krikbuzz.shared.RateLimiter;
import com.krikbuzz.web.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.Semaphore;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The time machine: the scorecard of the current run as it was after any of its balls. It only reads. */
@RestController
public class ScorecardController {

    // Many phones can share one IP, so this is more than one fan needs who taps "next ball" all the time.
    private static final int MAX_REQUESTS = 120;
    private static final Duration WINDOW = Duration.ofMinutes(1);

    private final MatchStore store;
    private final RateLimiter limiter;

    // At most 2 of the 10 database connections, so that many sliders never leave the next ball without one.
    private final Semaphore databaseTurn = new Semaphore(2, true);

    public ScorecardController(MatchStore store, RateLimiter limiter) {
        this.store = store;
        this.limiter = limiter;
    }

    /** The same JSON as GET /api/matches/{id}. */
    @GetMapping("/api/matches/{id}/scorecard")
    public MatchDetails scorecard(@PathVariable String id, @RequestParam long atSeq, HttpServletRequest http) {
        checkRate(http.getRemoteAddr());
        MatchRow match;
        List<Ball> balls;
        databaseTurn.acquireUninterruptibly();
        try {
            match = store.find(id); // Answers 404 if there is no such match.
            balls = store.findBallsOfRun(id, match.state().run(), Math.min(atSeq, match.lastSeq()));
        } finally {
            databaseTurn.release();
        }
        if (balls.isEmpty() || balls.getLast().seq() != atSeq) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_INPUT",
                    "atSeq must be a ball of the current match.");
        }

        // Bowl the match again, with the same engine that scored it the first time.
        MatchState state = ScoreEngine.start(match.state().run(),
                match.state().battingFirst(), match.state().battingSecond());
        for (Ball ball : balls) {
            state = ScoreEngine.apply(state, ball.delivery());
        }
        return MatchDetails.of(new MatchRow(id, match.title(), match.teamA(), match.teamB(), atSeq, state));
    }

    private void checkRate(String ip) {
        long waitMs = limiter.take("scorecard:ip:" + ip, MAX_REQUESTS, MAX_REQUESTS, WINDOW);
        if (waitMs > 0) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED",
                    "You looked at many balls in a short time. Please wait a moment.", Math.ceilDiv(waitMs, 1000L));
        }
    }
}
