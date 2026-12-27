package com.krikbuzz.live;

import com.krikbuzz.match.MatchDetails;
import com.krikbuzz.match.MatchRow;
import com.krikbuzz.match.MatchStore;
import jakarta.websocket.Session;
import java.io.IOException;
import org.springframework.stereotype.Component;
import org.springframework.util.MultiValueMap;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.adapter.NativeWebSocketSession;
import org.springframework.web.socket.handler.AbstractWebSocketHandler;
import org.springframework.web.util.UriComponentsBuilder;
import tools.jackson.databind.json.JsonMapper;

/** Opens and closes the connections on /ws. The sending is done by LiveClient. */
@Component
public class LiveSocketHandler extends AbstractWebSocketHandler {

    private static final CloseStatus INVALID_SINCE = new CloseStatus(4400, "since must be a whole number, 0 or more");
    private static final CloseStatus UNKNOWN_MATCH = new CloseStatus(4404, "There is no match with this id");
    private static final String CLIENT = "client";
    private static final long SEND_TIMEOUT_MS = 5000;

    private final MatchFeeds feeds;
    private final MatchStore store;
    private final JsonMapper json;

    public LiveSocketHandler(MatchFeeds feeds, MatchStore store, JsonMapper json) {
        this.feeds = feeds;
        this.store = store;
        this.json = json;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws IOException {
        if (feeds.isStopping()) {
            session.close(CloseStatus.GOING_AWAY);
            return;
        }
        MultiValueMap<String, String> query =
                UriComponentsBuilder.fromUri(session.getUri()).build().getQueryParams();
        MatchFeed feed = feeds.find(query.getFirst("matchId"));
        if (feed == null) {
            session.close(UNKNOWN_MATCH);
            return;
        }

        // The scorecard and its last seq come from the same row, so they always belong together.
        MatchRow match = store.find(query.getFirst("matchId"));
        long since;
        try {
            since = readSince(query.getFirst("since"), match.lastSeq());
        } catch (IllegalArgumentException e) {
            session.close(INVALID_SINCE);
            return;
        }

        setSendTimeout(session);
        String hello = json.writeValueAsString(new HelloMessage("hello", match.lastSeq(), MatchDetails.of(match)));
        LiveClient client = new LiveClient(session, feed, hello, since);
        session.getAttributes().put(CLIENT, client);
        client.start();
    }

    /** Without since, or with one from the future, the fan starts after the latest ball. */
    private long readSince(String text, long latestSeq) {
        if (text == null) {
            return latestSeq;
        }
        long since = Long.parseLong(text);
        if (since < 0) {
            throw new IllegalArgumentException("since is negative");
        }
        return Math.min(since, latestSeq);
    }

    /** Tomcat's own setting: a send that takes longer fails and closes the connection. The default is 20 s. */
    private void setSendTimeout(WebSocketSession session) {
        ((NativeWebSocketSession) session).getNativeSession(Session.class).getUserProperties()
                .put("org.apache.tomcat.websocket.BLOCKING_SEND_TIMEOUT", SEND_TIMEOUT_MS);
    }

    /** Fans send nothing but pongs. Whatever arrives only shows that the fan is still there. */
    @Override
    public void handleMessage(WebSocketSession session, WebSocketMessage<?> message) {
        LiveClient client = (LiveClient) session.getAttributes().get(CLIENT);
        if (client != null) {
            client.heard();
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        LiveClient client = (LiveClient) session.getAttributes().get(CLIENT);
        if (client != null) {
            client.stop();
        }
    }
}
