package com.krikbuzz.live;

import com.krikbuzz.match.Ball;
import com.krikbuzz.match.MatchStore;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentSkipListMap;
import tools.jackson.databind.json.JsonMapper;

/** The newest balls of one match, ready to send, and the fans connected to it on this instance. */
public class MatchFeed {

    private final String matchId;
    private final MatchStore store;
    private final JsonMapper json;

    // seq -> ball JSON, sorted by seq. Fans can read it while a ball is being added.
    private final ConcurrentSkipListMap<Long, String> ring = new ConcurrentSkipListMap<>();
    private final Set<LiveClient> clients = ConcurrentHashMap.newKeySet();

    // The fans of this match on the other app instances, a few seconds old at most.
    private volatile long fansElsewhere;

    // The newest ball in the ring. Only used inside the synchronized methods.
    private long lastSeq;

    MatchFeed(String matchId, long latestSeq, MatchStore store, JsonMapper json) {
        this.matchId = matchId;
        this.store = store;
        this.json = json;
        this.lastSeq = Math.max(0, latestSeq - MatchStore.REPLAY_SIZE);
        catchUp();
    }

    /** Takes a ball from Redis. Balls may arrive twice, late or in the wrong order. */
    synchronized void ingest(long seq, String ballJson) {
        if (seq <= lastSeq) {
            return;
        }
        if (seq > lastSeq + 1) {
            appendFromDatabase(seq - 1);
        }
        append(seq, ballJson);
        clients.forEach(LiveClient::wakeUp);
    }

    /** Takes every ball that is in the database but not in the ring. */
    synchronized void catchUp() {
        long before = lastSeq;
        appendFromDatabase(Long.MAX_VALUE);
        if (lastSeq > before) {
            clients.forEach(LiveClient::wakeUp);
        }
    }

    /** Changes the line of a ball in the ring and tells the fans. message is the finished JSON for them. */
    synchronized void replaceCommentary(long seq, String line, String message) {
        if (seq > lastSeq) {
            // The ball itself has not arrived yet. The one in the database already has the new line.
            catchUp();
        }
        // First the ring, then the message. So a fan who gets the ball too late for the message, gets it with
        // the new line. If the ball is too old for the ring, nothing changes there.
        ring.computeIfPresent(seq, (key, ballJson) ->
                json.writeValueAsString(json.readValue(ballJson, Ball.class).withCommentary(line)));
        broadcast(message);
    }

    private void appendFromDatabase(long upToSeq) {
        for (Ball ball : store.findBalls(matchId, lastSeq, upToSeq)) {
            append(ball.seq(), json.writeValueAsString(ball));
        }
    }

    private void append(long seq, String ballJson) {
        ring.put(seq, ballJson);
        lastSeq = seq;
        // Drop what is now too old. It stays in the database.
        ring.headMap(seq - MatchStore.REPLAY_SIZE, true).clear();
    }

    /** All balls in the ring with a higher seq, oldest first. */
    Map<Long, String> ballsAfter(long seq) {
        return ring.tailMap(seq, false);
    }

    /** For everything that is not a ball: chat, commentary, leaderboard, presence. */
    public void broadcast(String message) {
        clients.forEach(client -> client.offer(message));
    }

    void join(LiveClient client) {
        clients.add(client);
    }

    void leave(LiveClient client) {
        clients.remove(client);
    }

    /** Only the fans on this instance. */
    public int clientCount() {
        return clients.size();
    }

    /** Is anybody watching, on any instance? If not, no AI call is worth it. */
    public boolean isWatched() {
        return clientCount() > 0 || fansElsewhere > 0;
    }

    /** Tells the other instances about our fans, and our fans how many there are in total. */
    void updatePresence(Presence presence) {
        int fansHere = clientCount();
        fansElsewhere = presence.report(matchId, fansHere);
        broadcast("{\"type\":\"presence\",\"count\":" + (fansHere + fansElsewhere) + "}");
    }

    /** Closes every connection. The fans come back by themselves, and Caddy sends them to the other instance. */
    void disconnectAll(Presence presence) {
        clients.forEach(LiveClient::stop);
        presence.report(matchId, 0);
    }
}
