package com.krikbuzz.live;

import com.krikbuzz.shared.RedisGuard;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Tells every app instance, including this one, that a ball has a new commentary line. */
@Component
public class CommentaryPublisher {

    static final String CHANNEL = "commentary";

    private final MatchFeeds feeds;
    private final StringRedisTemplate redis;
    private final RedisGuard guard;
    private final JsonMapper json;

    public CommentaryPublisher(MatchFeeds feeds, StringRedisTemplate redis, RedisGuard guard, JsonMapper json) {
        this.feeds = feeds;
        this.redis = redis;
        this.guard = guard;
        this.json = json;
    }

    /** The line must be in the database already. */
    public void send(String matchId, long seq, String line) {
        String message = json.writeValueAsString(new CommentaryMessage("commentary", matchId, seq, line));
        guard.run(() -> redis.convertAndSend(CHANNEL, message), () -> {
            // Without Redis, at least the fans on this instance get it.
            feeds.onRedisCommentary(message);
            return null;
        });
    }
}
