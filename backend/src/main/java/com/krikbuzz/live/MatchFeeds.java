package com.krikbuzz.live;

import com.krikbuzz.match.MatchRow;
import com.krikbuzz.match.MatchStore;
import java.util.HashMap;
import java.util.Map;
import org.springframework.context.annotation.DependsOn;
import org.springframework.context.event.ContextClosedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** One feed per match, filled from the database at startup and from Redis after that. */
@Component
@DependsOn("matchSeeder") // The matches must exist before their feeds are made.
public class MatchFeeds {

    private final JsonMapper json;
    private final Presence presence;
    private final Map<String, MatchFeed> feeds = new HashMap<>();
    private volatile boolean stopping;

    public MatchFeeds(MatchStore store, Presence presence, JsonMapper json) {
        this.presence = presence;
        this.json = json;
        for (MatchRow match : store.findAll()) {
            feeds.put(match.id(), new MatchFeed(match.id(), match.lastSeq(), store, json));
        }
    }

    /** null if there is no such match. */
    public MatchFeed find(String matchId) {
        return feeds.get(matchId);
    }

    void onRedisMessage(String text) {
        BallMessage message = json.readValue(text, BallMessage.class);
        feeds.get(message.matchId()).ingest(message.seq(), message.json());
    }

    void onRedisFanMessage(String text) {
        FanMessage message = json.readValue(text, FanMessage.class);
        feeds.get(message.matchId()).broadcast(message.json());
    }

    void onRedisCommentary(String text) {
        CommentaryMessage message = json.readValue(text, CommentaryMessage.class);
        feeds.get(message.matchId()).replaceCommentary(message.seq(), message.text(), text);
    }

    /** The safety net. If Redis loses a ball or is down, the ball still arrives, only a little later. */
    @Scheduled(fixedDelay = 500)
    void catchUpFromDatabase() {
        feeds.values().forEach(MatchFeed::catchUp);
    }

    @Scheduled(fixedRate = 5000)
    void sendPresence() {
        if (!stopping) {
            feeds.values().forEach(feed -> feed.updatePresence(presence));
        }
    }

    /**
     * The first thing that happens when the app is asked to stop. Without it, the fans would stay connected for
     * as long as the rest of the app needs to stop, but get no more balls.
     */
    @EventListener(ContextClosedEvent.class)
    void disconnectEverybody() {
        stopping = true;
        feeds.values().forEach(feed -> feed.disconnectAll(presence));
    }

    /** From then on nobody may connect any more. */
    boolean isStopping() {
        return stopping;
    }
}
