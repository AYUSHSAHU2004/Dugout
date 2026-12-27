package com.krikbuzz.live;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.IntegrationTest;
import com.krikbuzz.commentary.LiveCommentary;
import com.krikbuzz.commentary.LiveLineCheck;
import com.krikbuzz.llm.FakeLlmClient;
import com.krikbuzz.llm.LlmRequest;
import com.krikbuzz.llm.LlmSettings;
import com.krikbuzz.llm.TestLlm;
import com.krikbuzz.match.Ball;
import com.krikbuzz.match.BallCommitted;
import com.krikbuzz.match.BallsResponse;
import com.krikbuzz.match.MatchService;
import com.krikbuzz.match.MatchStore;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The whole way of a live line: ball, FakeLlmClient, database, Redis, ring and fan. */
class LiveCommentaryTest extends IntegrationTest {

    private static final String SANDBOX = "sandbox";

    @Autowired
    MatchService matchService;

    @Autowired
    MatchStore store;

    @Autowired
    MatchFeeds feeds;

    @Autowired
    LiveLineCheck check;

    @Autowired
    CommentaryPublisher publisher;

    @Autowired
    FakeLlmClient llm;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    JsonMapper json;

    private final List<TestFan> fans = new ArrayList<>();

    @BeforeEach
    void startWithoutFans() throws InterruptedException {
        waitForFanCount(0);
        // The worker may still have balls of the test before in its queue. Without fans no new ones come in.
        Thread.sleep(500);
        llm.reset();
        llm.behave((request, timeout) -> goodAnswer(request));
    }

    @AfterEach
    void disconnectFans() {
        fans.forEach(TestFan::close);
        llm.reset();
    }

    @Test
    void aGoodLineReplacesTheBankLineEverywhere() throws Exception {
        TestFan fan = connect("");
        Ball ball = bowlUntilBigMoment();

        JsonNode message = fan.nextOfType("commentary");
        String line = goodLine(json.valueToTree(ball));
        assertThat(message.toString()).isEqualTo(json.writeValueAsString(
                new CommentaryMessage("commentary", SANDBOX, ball.seq(), line)));
        assertThat(ball.commentary()).as("the ball went out with its bank line").isNotNull().isNotEqualTo(line);

        // Replay from the ring, for example after a reconnect.
        TestFan late = connect("&since=" + (ball.seq() - 1));
        assertThat(late.nextOfType("ball").get("commentary").asString()).isEqualTo(line);
        // Replay over REST.
        BallsResponse answer = http.get().uri("/api/matches/sandbox/balls?since=" + (ball.seq() - 1)).exchange()
                .expectStatus().isOk().expectBody(BallsResponse.class).returnResult().getResponseBody();
        assertThat(answer.balls().getFirst()).isEqualTo(ball.withCommentary(line));
        assertThat(sourceOf(ball)).isEqualTo("live");

        // Only the JSON of this ball went to the AI, without the bank line.
        assertThat(json.readValue(llm.requests.getLast().user(), Ball.class)).isEqualTo(ball.withCommentary(null));
    }

    @Test
    void aCommentaryMessageIsNotABall() throws Exception {
        TestFan fan = connect("");
        long before = store.find(SANDBOX).lastSeq();
        Ball big = bowlUntilBigMoment();
        fan.nextOfType("commentary");
        Ball next = matchService.advanceBall(SANDBOX);

        // The line used no seq, and the ball was not sent a second time.
        assertThat(next.seq()).isEqualTo(big.seq() + 1);
        assertThat(TestFan.seq(fan.nextOfType("ball"))).isEqualTo(next.seq());
        assertThat(feeds.find(SANDBOX).ballsAfter(before)).hasSize((int) (next.seq() - before));
    }

    @Test
    void badAnswersLeaveTheBankLine() throws Exception {
        TestFan fan = connect("");
        List<Ball> balls = new ArrayList<>();
        for (String bad : List.of(
                "not json", "{\"line\":5}", "{\"line\":\"Nice.\",\"extra\":1}", "[]",
                "{\"line\":\"NAME hits a six and is caught for 57!\"}",
                "{\"line\":\"Kohli hits a six and is out!\"}",
                "{\"line\":\"NAME finds the boundary for four!\"}")) {
            llm.behave((request, timeout) ->
                    bad.replace("NAME", json.readTree(request.user()).get("batter").asString()));
            int requests = llm.requests.size();
            balls.add(bowlUntilBigMoment());
            waitForRequests(requests + 1);
        }
        llm.behave((request, timeout) -> goodAnswer(request));
        Ball good = bowlUntilBigMoment();

        // There is one worker, so a message for a bad answer would have come before this one.
        assertThat(TestFan.seq(fan.nextOfType("commentary"))).isEqualTo(good.seq());
        for (Ball ball : balls) {
            assertThat(sourceOf(ball)).isEqualTo("bank");
            assertThat(store.findBalls(SANDBOX, ball.seq() - 1, ball.seq())).containsExactly(ball);
        }
    }

    @Test
    void anLlmThatHangsFor30SecondsDoesNotDelayTheBalls() throws Exception {
        TestFan fan = connect("");
        fan.nextOfType("hello");
        long normal = medianBallTime(fan);

        CountDownLatch end = new CountDownLatch(1);
        // Even worse than a real client, because it ignores the timeout.
        llm.behave((request, timeout) -> {
            end.await(30, TimeUnit.SECONDS);
            return "{}";
        });
        llm.requests.clear();
        try {
            bowlUntilBigMoment();
            waitForRequests(1);
            fan.nextOfType("ball");
            long whileHanging = medianBallTime(fan);

            assertThat(whileHanging).isLessThan(normal * 2 + 20);
            // The worker still waits for its first answer. The other big moments wait or were skipped.
            assertThat(llm.requests).hasSize(1);
        } finally {
            end.countDown();
        }
    }

    /** Bowls 100 balls. Each must reach the fan within a second, with a line. Returns the median in ms. */
    private long medianBallTime(TestFan fan) throws InterruptedException {
        List<Long> times = new ArrayList<>();
        for (int i = 0; i < 100; i++) {
            long start = System.nanoTime();
            Ball ball = matchService.advanceBall(SANDBOX);
            times.add(Duration.ofNanos(System.nanoTime() - start).toMillis());
            JsonNode received;
            do {
                received = fan.nextOfType("ball");
            } while (TestFan.seq(received) < ball.seq());
            assertThat(received.get("commentary").asString()).isNotBlank();
            assertThat(Duration.between(ball.ts(), Instant.now())).isLessThan(Duration.ofSeconds(1));
        }
        times.sort(null);
        return times.get(50);
    }

    @Test
    void withoutFansNothingIsCalledAndEveryBallHasALine() {
        for (int i = 0; i < 100; i++) {
            assertThat(matchService.advanceBall(SANDBOX).commentary()).isNotBlank();
        }
        assertThat(llm.requests).isEmpty();
    }

    @Test
    void withoutAKeyOrWithABudgetOf0NothingIsCalled() throws Exception {
        Ball ball = bowlUntilBigMoment();
        TestFan fan = connect("");
        fan.nextOfType("hello");
        for (LlmSettings settings : List.of(TestLlm.settings("", 100, 100), TestLlm.settings("key", 0, 100),
                TestLlm.settings("key", 100, 0))) {
            FakeLlmClient client = new FakeLlmClient();
            LiveCommentary live = new LiveCommentary(feeds, TestLlm.service(client, settings), check, store,
                    publisher, json);
            live.onBallCommitted(new BallCommitted(ball, null, false));
            Thread.sleep(200);
            assertThat(client.requests).isEmpty();
            assertThat(sourceOf(ball)).isEqualTo("bank");
        }
        // The same with a key and a budget does call, so the check above means something.
        FakeLlmClient client = new FakeLlmClient();
        new LiveCommentary(feeds, TestLlm.service(client, TestLlm.SETTINGS), check, store, publisher, json)
                .onBallCommitted(new BallCommitted(ball, null, false));
        Thread.sleep(200);
        assertThat(client.requests).hasSize(1);
    }

    @Test
    void aLineThatArrivesBeforeItsBallIsNotLost() {
        MatchFeed otherInstance = new MatchFeed(SANDBOX, store.find(SANDBOX).lastSeq(), store, json);
        Ball ball = matchService.advanceBall(SANDBOX);
        store.saveLiveCommentary(SANDBOX, ball.seq(), "New line.");

        otherInstance.replaceCommentary(ball.seq(), "New line.", "{}");

        assertThat(json.readValue(otherInstance.ballsAfter(ball.seq() - 1).get(ball.seq()), Ball.class))
                .isEqualTo(ball.withCommentary("New line."));
    }

    private String goodAnswer(LlmRequest request) {
        return json.writeValueAsString(Map.of("line", goodLine(json.readTree(request.user()))));
    }

    /** Works for a six, also off a no-ball, and for every kind of wicket: "Asa Birch is run out!" */
    private static String goodLine(JsonNode ball) {
        JsonNode wicket = ball.get("wicket");
        if (wicket.isNull()) {
            String end = ball.get("legal").asBoolean() ? "!" : " off a no-ball!";
            return ball.get("batter").asString() + " hits a huge six" + end;
        }
        return wicket.get("playerOut").asString() + " is " + wicket.get("kind").asString().replace('_', ' ') + "!";
    }

    private Ball bowlUntilBigMoment() {
        Ball ball;
        do {
            ball = matchService.advanceBall(SANDBOX);
        } while (ball.wicket() == null && ball.runsBat() != 6);
        return ball;
    }

    private String sourceOf(Ball ball) {
        return jdbc.queryForObject("SELECT commentary_source FROM balls WHERE match_id = ? AND seq = ?",
                String.class, SANDBOX, ball.seq());
    }

    private TestFan connect(String since) throws InterruptedException {
        int before = feeds.find(SANDBOX).clientCount();
        TestFan fan = TestFan.connect(port, "?matchId=sandbox" + since);
        fans.add(fan);
        waitForFanCount(before + 1);
        return fan;
    }

    private void waitForFanCount(int count) throws InterruptedException {
        for (int i = 0; i < 200 && feeds.find(SANDBOX).clientCount() != count; i++) {
            Thread.sleep(50);
        }
        assertThat(feeds.find(SANDBOX).clientCount()).isEqualTo(count);
    }

    private void waitForRequests(int count) throws InterruptedException {
        for (int i = 0; i < 200 && llm.requests.size() < count; i++) {
            Thread.sleep(20);
        }
        assertThat(llm.requests).hasSizeGreaterThanOrEqualTo(count);
    }
}
