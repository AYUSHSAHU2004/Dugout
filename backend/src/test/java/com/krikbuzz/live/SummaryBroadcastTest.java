package com.krikbuzz.live;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.IntegrationTest;
import com.krikbuzz.llm.FakeLlmClient;
import com.krikbuzz.llm.TestLlm;
import com.krikbuzz.match.Ball;
import com.krikbuzz.match.BallCommitted;
import com.krikbuzz.match.MatchService;
import com.krikbuzz.match.MatchStore;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Phase;
import com.krikbuzz.summary.InningsSummarizer;
import com.krikbuzz.summary.InningsSummary;
import com.krikbuzz.summary.SummaryStore;
import com.krikbuzz.summary.SummaryWriter;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The way of a summary to the fans, and when the AI is asked for it. */
class SummaryBroadcastTest extends IntegrationTest {

    private static final String SANDBOX = "sandbox";

    @Autowired
    MatchService matchService;

    @Autowired
    MatchStore store;

    @Autowired
    MatchFeeds feeds;

    @Autowired
    SummaryStore summaries;

    @Autowired
    FanMessagePublisher publisher;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    JsonMapper json;

    private TestFan fan;

    @AfterEach
    void everyFanIsGone() throws InterruptedException {
        if (fan != null) {
            fan.close();
        }
        waitForFanCount(0);
    }

    @Test
    void fansGetTheSummaryOnceAndItIsTheStoredOne() throws Exception {
        connect();
        Ball first = bowlToTheEndOfAnInnings();
        JsonNode message = fan.nextOfType("innings_summary");
        assertThat(message.get("afterSeq").asLong()).isEqualTo(first.seq());

        // The next one is about the next innings, so the first one was not sent twice.
        Ball second = bowlToTheEndOfAnInnings();
        JsonNode next = fan.nextOfType("innings_summary");
        assertThat(next.get("afterSeq").asLong()).isEqualTo(second.seq());

        JsonNode stored = json.readTree(http.get().uri("/api/matches/sandbox/summary").exchange()
                .expectStatus().isOk().expectBody(String.class).returnResult().getResponseBody()).get("summaries");
        assertThat(stored.get(stored.size() - 1)).isEqualTo(next);
        assertThat(stored.get(stored.size() - 2)).isEqualTo(message);
    }

    @Test
    void theAiIsAskedOnlyWhileSomebodyIsWatching() throws Exception {
        waitForFanCount(0);
        FakeLlmClient client = new FakeLlmClient();
        assertThat(makeSummaryWith(client).highlights()).hasSize(3).allMatch(one -> one.source().equals("template"));
        assertThat(client.requests).isEmpty();

        connect();
        // Gives the plain sentences back with another end.
        client.behave((request, timeout) -> {
            var answer = json.createObjectNode();
            for (JsonNode one : json.readTree(request.user()).get("highlights")) {
                answer.put(one.get("kind").asString(), one.get("plain").asString().replaceAll("[.]$", "!"));
            }
            return answer.toString();
        });
        assertThat(makeSummaryWith(client).highlights()).hasSize(3)
                .allMatch(one -> one.source().equals("ai") && one.text().endsWith("!"));
        assertThat(client.requests).hasSize(1);
    }

    @Test
    void anAiThatHangsDoesNotHoldUpTheBall() throws Exception {
        connect();
        Ball last = bowlToTheEndOfAnInnings();
        fan.nextOfType("innings_summary");
        jdbc.update("DELETE FROM innings_summaries WHERE match_id = ? AND run = ?", SANDBOX, last.run());
        FakeLlmClient client = new FakeLlmClient();
        CountDownLatch end = new CountDownLatch(1);
        client.behave((request, timeout) -> {
            end.await(30, TimeUnit.SECONDS);
            return "{}";
        });
        try {
            long start = System.nanoTime();
            summarizer(client).onBallCommitted(new BallCommitted(last, null, true));
            assertThat(System.nanoTime() - start).isLessThan(TimeUnit.MILLISECONDS.toNanos(100));
            for (int i = 0; i < 100 && client.requests.isEmpty(); i++) {
                Thread.sleep(20);
            }
            assertThat(client.requests).as("the AI hangs now").hasSize(1);

            Ball next = matchService.advanceBall(SANDBOX);
            JsonNode received;
            do {
                received = fan.nextOfType("ball");
            } while (TestFan.seq(received) < next.seq());
            assertThat(TestFan.seq(received)).isEqualTo(next.seq());
        } finally {
            end.countDown();
        }
    }

    private InningsSummarizer summarizer(FakeLlmClient client) {
        SummaryWriter writer = new SummaryWriter(TestLlm.service(client, TestLlm.SETTINGS), json);
        return new InningsSummarizer(store, summaries, writer, feeds, publisher, json);
    }

    /** Lets an innings end, removes the summary that the app made, and makes it again with this AI. */
    private InningsSummary makeSummaryWith(FakeLlmClient client) throws InterruptedException {
        Ball last = bowlToTheEndOfAnInnings();
        waitForSummary(last);
        jdbc.update("DELETE FROM innings_summaries WHERE match_id = ? AND run = ? AND innings = ?",
                SANDBOX, last.run(), last.innings());
        summarizer(client).onBallCommitted(new BallCommitted(last, null, true));
        return waitForSummary(last);
    }

    private InningsSummary waitForSummary(Ball last) throws InterruptedException {
        for (int i = 0; i < 100; i++) {
            var found = jdbc.queryForList("""
                    SELECT content FROM innings_summaries WHERE match_id = ? AND run = ? AND innings = ?
                    """, String.class, SANDBOX, last.run(), last.innings());
            if (!found.isEmpty()) {
                return json.readValue(found.getFirst(), InningsSummary.class);
            }
            Thread.sleep(50);
        }
        throw new AssertionError("No summary after ball " + last.seq());
    }

    private Ball bowlToTheEndOfAnInnings() {
        while (true) {
            Ball ball = matchService.advanceBall(SANDBOX);
            MatchState after = store.find(SANDBOX).state();
            if (after.innings() != ball.innings() || after.phase() == Phase.COMPLETE) {
                return ball;
            }
        }
    }

    private void connect() throws InterruptedException {
        waitForFanCount(0);
        fan = TestFan.connect(port, "?matchId=sandbox");
        waitForFanCount(1);
        fan.nextOfType("hello");
    }

    private void waitForFanCount(int count) throws InterruptedException {
        for (int i = 0; i < 200 && feeds.find(SANDBOX).clientCount() != count; i++) {
            Thread.sleep(50);
        }
        assertThat(feeds.find(SANDBOX).clientCount()).isEqualTo(count);
    }
}
