package com.krikbuzz.live;

import com.krikbuzz.match.BallCommitted;
import com.krikbuzz.prediction.OverResult;
import com.krikbuzz.prediction.PredictionStore;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** After an over is scored, tells all fans its result and the new leaderboard. */
@Component
public class OverResultPublisher {

    private static final Logger log = LoggerFactory.getLogger(OverResultPublisher.class);

    private final PredictionStore predictions;
    private final FanMessagePublisher publisher;
    private final JsonMapper json;

    // Not on the thread of the match, so the next ball never waits for this. Only one thread, so an
    // older leaderboard can never be sent after a newer one.
    private final ExecutorService thread = Executors.newSingleThreadExecutor(Thread.ofVirtual().factory());

    public OverResultPublisher(PredictionStore predictions, FanMessagePublisher publisher, JsonMapper json) {
        this.predictions = predictions;
        this.publisher = publisher;
        this.json = json;
    }

    @EventListener
    void onBallCommitted(BallCommitted event) {
        if (event.overResult() != null) {
            thread.execute(() -> publish(event.overResult()));
        }
    }

    private void publish(OverResult result) {
        String matchId = result.matchId();
        try {
            publisher.send(matchId, json.writeValueAsString(result));
            // Without a user id, so the message that everybody gets never contains "me".
            publisher.send(matchId, json.writeValueAsString(new LeaderboardMessage("leaderboard", matchId,
                    predictions.leaderboard(matchId, null).leaderboard())));
        } catch (RuntimeException e) {
            log.warn("Could not send the result of over {} of {}", result.over(), matchId, e);
        }
    }
}
