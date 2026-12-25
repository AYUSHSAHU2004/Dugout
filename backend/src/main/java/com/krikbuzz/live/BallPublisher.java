package com.krikbuzz.live;

import com.krikbuzz.match.Ball;
import com.krikbuzz.match.BallCommitted;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Tells every app instance, including this one, about a new ball. */
@Component
public class BallPublisher {

    static final String CHANNEL = "balls";

    private static final Logger log = LoggerFactory.getLogger(BallPublisher.class);

    private final StringRedisTemplate redis;
    private final JsonMapper json;

    public BallPublisher(StringRedisTemplate redis, JsonMapper json) {
        this.redis = redis;
        this.json = json;
    }

    // On its own thread, because with Redis down this waits 2 seconds, and that must not slow down the match.
    @EventListener
    void onBallCommitted(BallCommitted event) {
        Thread.startVirtualThread(() -> publish(event.ball()));
    }

    private void publish(Ball ball) {
        try {
            BallMessage message = new BallMessage(ball.matchId(), ball.seq(), json.writeValueAsString(ball));
            redis.convertAndSend(CHANNEL, json.writeValueAsString(message));
        } catch (RuntimeException e) {
            // Nothing is lost. MatchFeeds finds the ball in the database within 500 ms.
            log.warn("Could not publish ball {} of {} to Redis: {}", ball.seq(), ball.matchId(), e.getMessage());
        }
    }
}
