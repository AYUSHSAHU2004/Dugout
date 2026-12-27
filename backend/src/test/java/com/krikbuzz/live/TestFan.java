package com.krikbuzz.live;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** A real WebSocket client that keeps every message in the order in which it arrived. */
class TestFan implements WebSocket.Listener {

    private static final HttpClient HTTP = HttpClient.newHttpClient();
    private static final JsonMapper JSON = new JsonMapper();

    final CompletableFuture<Integer> closeCode = new CompletableFuture<>();
    private final BlockingQueue<JsonNode> messages = new LinkedBlockingQueue<>();
    private final StringBuilder text = new StringBuilder();
    private final boolean reads;
    private final WebSocket socket;

    private TestFan(int port, String query, boolean reads) {
        this.reads = reads;
        this.socket = HTTP.newWebSocketBuilder()
                .buildAsync(URI.create("ws://localhost:" + port + "/ws" + query), this).join();
    }

    static TestFan connect(int port, String query) {
        return new TestFan(port, query, true);
    }

    /** Connects but never takes anything from the network, like a phone in a tunnel. */
    static TestFan connectWithoutReading(int port, String query) {
        return new TestFan(port, query, false);
    }

    @Override
    public void onOpen(WebSocket webSocket) {
        if (reads) {
            webSocket.request(Long.MAX_VALUE);
        }
    }

    @Override
    public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
        text.append(data);
        if (last) {
            messages.add(JSON.readTree(text.toString()));
            text.setLength(0);
        }
        return null;
    }

    @Override
    public CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
        closeCode.complete(statusCode);
        return null;
    }

    /** The next message. Fails the test if none comes in time. */
    JsonNode next(Duration timeout) throws InterruptedException {
        JsonNode message = messages.poll(timeout.toMillis(), TimeUnit.MILLISECONDS);
        if (message == null) {
            throw new AssertionError("No message within " + timeout);
        }
        return message;
    }

    /** The next ball, hello or test message. The other types can arrive at any time, so they are skipped. */
    JsonNode next() throws InterruptedException {
        return nextWhere(type -> !List.of("presence", "over_result", "leaderboard", "commentary",
                "innings_summary").contains(type));
    }

    /** The next message of this type. All others are skipped. */
    JsonNode nextOfType(String type) throws InterruptedException {
        return nextWhere(type::equals);
    }

    private JsonNode nextWhere(Predicate<String> wanted) throws InterruptedException {
        // One limit for all, because presence comes again and again and would start a new wait each time.
        long end = System.nanoTime() + Duration.ofSeconds(10).toNanos();
        JsonNode message;
        do {
            message = next(Duration.ofNanos(end - System.nanoTime()));
        } while (!wanted.test(type(message)));
        return message;
    }

    /** Takes messages up to and including the ball with this seq. Fails if one of them is not a ball. */
    List<JsonNode> ballsUpTo(long seq) throws InterruptedException {
        List<JsonNode> balls = new ArrayList<>();
        do {
            JsonNode message = next();
            if (!type(message).equals("ball")) {
                throw new AssertionError("Expected a ball but got " + message);
            }
            balls.add(message);
        } while (seq(balls.getLast()) < seq);
        return balls;
    }

    static String type(JsonNode message) {
        return message.get("type").asString();
    }

    static long seq(JsonNode ball) {
        return ball.get("seq").asLong();
    }

    /** Says goodbye properly. */
    void close() {
        socket.sendClose(WebSocket.NORMAL_CLOSURE, "");
    }

    /** Just drops the connection. */
    void abort() {
        socket.abort();
    }
}
