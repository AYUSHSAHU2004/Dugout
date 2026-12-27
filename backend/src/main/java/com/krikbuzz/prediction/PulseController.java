package com.krikbuzz.prediction;

import com.krikbuzz.match.MatchStore;
import com.krikbuzz.match.OverRef;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.shared.RedisGuard;
import com.krikbuzz.web.ApiException;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.Semaphore;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.json.JsonMapper;

/** The crowd pulse: how the fans picked for an over, once nobody can pick it any more. Public, and it only reads. */
@RestController
public class PulseController {

    private static final Duration REMEMBER = Duration.ofMinutes(5);

    private final MatchStore matches;
    private final PredictionStore predictions;
    private final StringRedisTemplate redis;
    private final RedisGuard guard;
    private final JsonMapper json;

    // All pages ask in the moment an over locks. At most 2 of them use the database at the same time, so the
    // next ball always gets a connection. Those who waited then find the answer of the first one in Redis.
    private final Semaphore turn = new Semaphore(2, true);

    public PulseController(MatchStore matches, PredictionStore predictions, StringRedisTemplate redis,
                           RedisGuard guard, JsonMapper json) {
        this.matches = matches;
        this.predictions = predictions;
        this.redis = redis;
        this.guard = guard;
        this.json = json;
    }

    /** Always about the current run. */
    @GetMapping("/api/matches/{id}/predictions/pulse")
    public Pulse pulse(@PathVariable String id, @RequestParam int innings, @RequestParam int over) {
        if (innings < 1 || innings > 2 || over < 1 || over > OverRef.LAST_OVER) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_INPUT",
                    "innings must be 1 or 2, and over must be from 1 to " + OverRef.LAST_OVER + ".");
        }
        turn.acquireUninterruptibly();
        try {
            // Answers 404 if there is no such match. This needs no lock on the row: the first ball of an over
            // waits for every prediction that is being saved. So once we see that ball, no pick is missing.
            MatchState state = matches.find(id).state();
            Integer openIn = PredictionRules.runFor(state, innings, over);
            // In the last over of a match, innings 1 over 1 is open for the next run, but locked in this one.
            if (openIn != null && openIn == state.run()) {
                throw new ApiException(HttpStatus.CONFLICT, "OVER_NOT_LOCKED",
                        "This over has not started. How fans picked is shown when nobody can pick any more.");
            }
            return lockedPulse(id, state.run(), innings, over);
        } finally {
            turn.release();
        }
    }

    /** The picks of a locked over never change, so the answer in Redis is never an old one. */
    private Pulse lockedPulse(String matchId, int run, int innings, int over) {
        String key = "pulse:" + matchId + ":" + run + ":" + innings + ":" + over;
        String remembered = guard.run(() -> redis.opsForValue().get(key), () -> null);
        if (remembered != null) {
            return json.readValue(remembered, Pulse.class);
        }
        Map<String, Integer> picks = predictions.countPicks(matchId, run, innings, over);
        int fans = picks.values().stream().mapToInt(Integer::intValue).sum();
        Pulse pulse = new Pulse(run, innings, over, fans, picks);
        guard.run(() -> {
            redis.opsForValue().set(key, json.writeValueAsString(pulse), REMEMBER);
            return null;
        }, () -> null);
        return pulse;
    }
}
