package com.krikbuzz.live;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.IntegrationTest;
import com.krikbuzz.commentary.CommentaryBank;
import com.krikbuzz.match.Ball;
import com.krikbuzz.match.DeliveryGenerator;
import com.krikbuzz.match.MatchService;
import com.krikbuzz.match.MatchStore;
import com.krikbuzz.prediction.OverScorer;
import java.io.DataInputStream;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.stream.LongStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class LiveSocketTest extends IntegrationTest {

    private static final String SANDBOX = "sandbox";

    @Autowired
    MatchService matchService;

    @Autowired
    MatchStore store;

    @Autowired
    MatchFeeds feeds;

    @Autowired
    OverScorer overScorer;

    @Autowired
    CommentaryBank commentary;

    @Autowired
    TransactionTemplate transaction;

    @Autowired
    JsonMapper json;

    private MatchFeed feed;

    @BeforeEach
    void findFeed() {
        feed = feeds.find(SANDBOX);
    }

    /** A fan leaves the feed as the last step of its writer thread, so 0 fans also means 0 threads left. */
    @AfterEach
    void everyFanIsCleanedUp() throws InterruptedException {
        waitForFanCount(0);
    }

    @Test
    void helloComesFirstAndThenTheMissedBallsInOrder() throws Exception {
        advance(12);
        long latest = latestSeq();

        TestFan fan = connect("&since=" + (latest - 10));

        JsonNode hello = fan.next();
        assertThat(TestFan.type(hello)).isEqualTo("hello");
        assertThat(hello.get("latestSeq").asLong()).isEqualTo(latest);
        assertThat(hello.get("match").get("match").get("lastSeq").asLong()).isEqualTo(latest);
        assertThat(hello.get("match").get("scorecard").isArray()).isTrue();

        List<Ball> received = fan.ballsUpTo(latest).stream().map(ball -> json.treeToValue(ball, Ball.class)).toList();
        assertThat(received).isEqualTo(store.findBalls(SANDBOX, latest - 10, latest));
        fan.close();
    }

    @Test
    void replayGoesOverIntoLiveWithoutGapOrDuplicate200Times() throws Exception {
        advance(40);
        AtomicBoolean running = new AtomicBoolean(true);
        Thread publisher = Thread.startVirtualThread(() -> {
            while (running.get()) {
                matchService.advanceBall(SANDBOX);
            }
        });
        Random random = new Random();

        try {
            for (int i = 0; i < 200; i++) {
                long since = latestSeq() - random.nextInt(30);
                TestFan fan = connect("&since=" + since);
                long latestAtConnect = fan.next().get("latestSeq").asLong();
                // Read on until at least 3 balls are live ones.
                List<JsonNode> balls = fan.ballsUpTo(latestAtConnect + 3);
                assertThat(balls).extracting(TestFan::seq).as("connection %d", i)
                        .containsExactlyElementsOf(seqs(since + 1, latestAtConnect + 3));
                fan.abort();
            }
        } finally {
            running.set(false);
            publisher.join();
        }
    }

    @Test
    void slowFanDoesNotDelayAFastOneAndIsDropped() throws Exception {
        TestFan slow = TestFan.connectWithoutReading(port, "?matchId=sandbox");
        TestFan fast = connect("");
        TestFan.type(fast.next());
        waitForFanCount(2);

        // 20 MB is more than the network buffers hold, so the writer of the slow fan gets stuck.
        String big = "{\"type\":\"test\",\"text\":\"" + "x".repeat(200_000) + "\"}";
        for (int i = 0; i < 100; i++) {
            feed.broadcast(big);
        }
        long blockedSince = System.nanoTime();
        for (int i = 0; i < 100; i++) {
            assertThat(TestFan.type(fast.next())).isEqualTo("test");
        }

        for (int i = 0; i < 20; i++) {
            Ball ball = matchService.advanceBall(SANDBOX);
            assertThat(TestFan.seq(fast.next())).isEqualTo(ball.seq());
            assertThat(Duration.between(ball.ts(), Instant.now())).isLessThan(Duration.ofSeconds(1));
        }
        assertThat(feed.clientCount()).as("the slow fan is still stuck").isEqualTo(2);

        waitForFanCount(1);
        long droppedAfter = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - blockedSince);
        assertThat(droppedAfter).isBetween(4000L, 8000L);

        Ball ball = matchService.advanceBall(SANDBOX);
        assertThat(TestFan.seq(fast.next())).isEqualTo(ball.seq());
        fast.close();
        slow.abort();
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "&since=999999999"})
    void withoutSinceOrFromTheFutureOnlyLiveBallsCome(String since) throws Exception {
        advance(3);
        long latest = latestSeq();

        TestFan fan = connect(since);
        assertThat(fan.next().get("latestSeq").asLong()).isEqualTo(latest);
        advance(2);

        assertThat(fan.ballsUpTo(latest + 2)).extracting(TestFan::seq).containsExactly(latest + 1, latest + 2);
        fan.close();
    }

    @Test
    void ballsThatRedisLosesStillArrive() throws Exception {
        TestFan fan = connect("");
        long latest = fan.next().get("latestSeq").asLong();

        silentService().advanceBall(SANDBOX);
        silentService().advanceBall(SANDBOX);

        assertThat(fan.ballsUpTo(latest + 2)).extracting(TestFan::seq).containsExactly(latest + 1, latest + 2);
        fan.close();
    }

    @Test
    void lateDoubleAndEarlyRedisMessagesDoNotMatter() throws Exception {
        TestFan fan = connect("");
        long latest = fan.next().get("latestSeq").asLong();
        MatchService silent = silentService();
        String first = json.writeValueAsString(silent.advanceBall(SANDBOX));
        silent.advanceBall(SANDBOX);
        String third = json.writeValueAsString(silent.advanceBall(SANDBOX));

        feed.ingest(latest + 3, third);
        feed.ingest(latest + 1, first);
        feed.ingest(latest + 3, third);
        advance(1);

        assertThat(fan.ballsUpTo(latest + 4)).extracting(TestFan::seq)
                .containsExactlyElementsOf(seqs(latest + 1, latest + 4));
        fan.close();
    }

    @Test
    void afterAnOverEveryFanGetsItsResultAndTheLeaderboard() throws Exception {
        TestFan fan = connect("");
        long before = latestSeq();

        JsonNode result = null;
        while (result == null) {
            // Bowl until an over ends. A new over then starts with ball 1.
            advance(1);
            Ball last = store.findBalls(SANDBOX, latestSeq() - 1, latestSeq()).getFirst();
            if (last.ballInOver() == 1 && latestSeq() > before + 1) {
                result = fan.nextOfType("over_result");
                Ball previous = store.findBalls(SANDBOX, last.seq() - 2, last.seq() - 1).getFirst();
                int runs = store.findBalls(SANDBOX, 0, last.seq()).stream()
                        .filter(ball -> ball.run() == previous.run() && ball.innings() == previous.innings()
                                && ball.over() == previous.over())
                        .mapToInt(Ball::runs).sum();
                String bucket = runs <= 5 ? "0-5" : runs <= 10 ? "6-10" : "11+";
                assertThat(result).isEqualTo(json.readTree(json.writeValueAsString(Map.of(
                        "type", "over_result", "matchId", SANDBOX, "run", previous.run(),
                        "innings", previous.innings(), "over", previous.over(), "runs", runs, "bucket", bucket))));
            }
        }

        JsonNode leaderboard = fan.nextOfType("leaderboard");
        assertThat(leaderboard.propertyNames()).containsExactlyInAnyOrder("type", "matchId", "leaderboard");
        assertThat(leaderboard.get("matchId").asString()).isEqualTo(SANDBOX);
        assertThat(leaderboard.get("leaderboard").isArray()).isTrue();
        fan.close();
    }

    /** By hand, because the WebSocket client of Java cannot ask for compression. Every browser does. */
    @Test
    void theServerDoesNotAgreeToCompression() throws Exception {
        try (Socket socket = new Socket("localhost", port)) {
            socket.setSoTimeout(10_000);
            socket.getOutputStream().write(("GET /ws?matchId=sandbox HTTP/1.1\r\n"
                    + "Host: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n"
                    + "Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n"
                    + "Sec-WebSocket-Extensions: permessage-deflate; client_max_window_bits\r\n\r\n")
                    .getBytes(StandardCharsets.US_ASCII));

            DataInputStream in = new DataInputStream(socket.getInputStream());
            StringBuilder answer = new StringBuilder();
            while (answer.indexOf("\r\n\r\n") < 0) {
                answer.append((char) in.readUnsignedByte());
            }
            assertThat(answer.toString()).startsWith("HTTP/1.1 101").doesNotContainIgnoringCase("Sec-WebSocket-Extensions");
            // hello is one whole text message. If it were compressed, this byte would be 0xC1.
            assertThat(in.readUnsignedByte()).isEqualTo(0x81);
        }
    }

    @Test
    void presenceCountsTheFansOfThisMatch() throws Exception {
        TestFan one = connect("");
        TestFan two = connect("");
        waitForFanCount(2);
        one.next();

        JsonNode presence = one.next(Duration.ofSeconds(6));

        assertThat(presence).isEqualTo(json.readTree("{\"type\":\"presence\",\"count\":2}"));
        one.close();
        two.abort();
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "?matchId=", "?matchId=nope", "?matchId=nope&since=abc"})
    void unknownMatchIsClosedWith4404(String query) throws Exception {
        assertThat(TestFan.connect(port, query).closeCode.get(5, TimeUnit.SECONDS)).isEqualTo(4404);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "-1", "abc", "1.5", "99999999999999999999"})
    void invalidSinceIsClosedWith4400(String since) throws Exception {
        TestFan fan = connect("&since=" + since);
        assertThat(fan.closeCode.get(5, TimeUnit.SECONDS)).isEqualTo(4400);
    }

    private TestFan connect(String since) {
        return TestFan.connect(port, "?matchId=sandbox" + since);
    }

    private void advance(int balls) {
        for (int i = 0; i < balls; i++) {
            matchService.advanceBall(SANDBOX);
        }
    }

    private long latestSeq() {
        return store.find(SANDBOX).lastSeq();
    }

    /** Stores balls but publishes nothing, as if Redis were down. */
    private MatchService silentService() {
        return new MatchService(store, new DeliveryGenerator(new Random()), overScorer, commentary, transaction,
                event -> { });
    }

    private static List<Long> seqs(long from, long to) {
        return LongStream.rangeClosed(from, to).boxed().toList();
    }

    private void waitForFanCount(int count) throws InterruptedException {
        for (int i = 0; i < 200 && feed.clientCount() != count; i++) {
            Thread.sleep(50);
        }
        assertThat(feed.clientCount()).isEqualTo(count);
    }
}
