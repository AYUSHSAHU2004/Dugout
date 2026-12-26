package com.krikbuzz.live;

import com.krikbuzz.shared.RedisGuard;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Sends a message that is not a ball to all fans of one match, on every app instance. */
@Component
public class FanMessagePublisher {

    static final String CHANNEL = "messages";

    private final MatchFeeds feeds;
    private final StringRedisTemplate redis;
    private final RedisGuard guard;
    private final JsonMapper json;

    public FanMessagePublisher(MatchFeeds feeds, StringRedisTemplate redis, RedisGuard guard, JsonMapper json) {
        this.feeds = feeds;
        this.redis = redis;
        this.guard = guard;
        this.json = json;
    }

    /** message is the finished JSON that the fans get. */
    public void send(String matchId, String message) {
        String wrapped = json.writeValueAsString(new FanMessage(matchId, message));
        guard.run(() -> redis.convertAndSend(CHANNEL, wrapped), () -> {
            // Without Redis, at least the fans on this instance get it.
            feeds.find(matchId).broadcast(message);
            return null;
        });
    }
}
