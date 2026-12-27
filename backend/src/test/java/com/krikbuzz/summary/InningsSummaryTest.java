package com.krikbuzz.summary;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.live.FanMessagePublisher;
import com.krikbuzz.live.MatchFeeds;
import com.krikbuzz.match.Ball;
import com.krikbuzz.match.MatchRow;
import com.krikbuzz.prediction.SandboxTest;
import com.krikbuzz.scoring.BattingCard;
import com.krikbuzz.scoring.Delivery;
import com.krikbuzz.scoring.ExtraType;
import com.krikbuzz.scoring.ScoreEngine;
import com.krikbuzz.scoring.Team;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import tools.jackson.databind.json.JsonMapper;

/**
 * Whole innings in sandbox, with the Paper Pandas always batting first. All expected numbers were added up by
 * hand. The app has no AI key for summaries here, so all sentences are templates.
 */
class InningsSummaryTest extends SandboxTest {

    private static final Delivery WIDE = new Delivery(0, 1, ExtraType.WIDE, null);

    @Autowired
    SummaryStore summaries;

    @Autowired
    SummaryWriter writer;

    @Autowired
    MatchFeeds feeds;

    @Autowired
    FanMessagePublisher publisher;

    @Autowired
    InningsSummarizer summarizer;

    @Autowired
    JsonMapper json;

    @BeforeEach
    void startRunWithPandasBatting() {
        MatchRow match = matches.find(SANDBOX);
        Team first = match.state().battingFirst();
        Team second = match.state().battingSecond();
        boolean pandasFirst = first.name().equals("Paper Pandas");
        matches.updateMatch(SANDBOX, match.lastSeq(), ScoreEngine.start(match.state().run() + 1,
                pandasFirst ? first : second, pandasFirst ? second : first));
    }

    /** Asa hits 26 in over 1. Sam takes 6 wickets in over 2 and Tom the last 4 in over 3: 26 all out. */
    private void pandasAllOutFor26() {
        bowl(runs(6), runs(6), runs(6), runs(4), runs(4), runs(0));
        bowlWickets(10);
    }

    private void bowlWickets(int count) {
        for (int i = 0; i < count; i++) {
            bowlWicket();
        }
    }

    @Test
    void allOut() throws Exception {
        pandasAllOutFor26();
        InningsSummary summary = waitForSummary(1);

        assertThat(summary).isEqualTo(new InningsSummary("innings_summary", SANDBOX, state().run(), 1,
                matches.find(SANDBOX).lastSeq(), "Paper Pandas", 26, 10, "2.4", "Cardboard Cobras need 27 to win",
                List.of(
                        template("best_bowler", "Sam Teasel took 6 wickets for 0 runs, and nobody did better."),
                        template("best_over", "Over 1 brought 26 runs, and no other over brought more."),
                        template("top_batter", "Asa Birch made 26 runs from 7 balls, and nobody made more."))));
    }

    @Test
    void successfulChase() throws Exception {
        pandasAllOutFor26();
        bowl(runs(6), runs(6), runs(6), runs(6), WIDE, runs(6));
        InningsSummary summary = waitForSummary(2);

        assertThat(summary.outcome()).isEqualTo("Cardboard Cobras won by 10 wickets");
        assertThat(summary.runs() + "/" + summary.wickets() + " " + summary.overs()).isEqualTo("31/0 0.5");
        assertThat(summary.highlights()).containsExactly(
                template("top_batter", "Lou Maple made 30 runs from 5 balls, and nobody made more."),
                template("best_over", "Over 1 brought 31 runs, and no other over brought more."),
                template("partnership",
                        "Lou Maple and Max Nettle put on 31 runs together, and no pair put on more."));
    }

    @Test
    void tie() throws Exception {
        pandasAllOutFor26();
        bowl(runs(6), runs(6), runs(6), runs(4), runs(4), runs(0));
        bowlWickets(10);
        InningsSummary summary = waitForSummary(2);

        assertThat(summary.outcome()).isEqualTo("Match tied");
        assertThat(summary.battingTeam()).isEqualTo("Cardboard Cobras");
        assertThat(summary.highlights()).extracting(HighlightLine::text).startsWith(
                "Hal Ivy took 6 wickets for 0 runs, and nobody did better.");
    }

    @Test
    void veryShortInnings() throws Exception {
        bowlWickets(10);
        assertThat(waitForSummary(1).highlights()).containsExactly(
                template("best_bowler", "Ray Sorrel took 6 wickets for 0 runs, and nobody did better."),
                template("top_batter", "Asa Birch made 0 runs from 1 ball, and nobody made more."),
                template("partnership", "Asa Birch and Ben Cedar put on 0 runs together, and no pair put on more."));

        // One wide wins the match.
        bowl(WIDE);
        InningsSummary chase = waitForSummary(2);
        assertThat(chase.outcome()).isEqualTo("Cardboard Cobras won by 10 wickets");
        assertThat(chase.highlights()).containsExactly(
                template("partnership", "Lou Maple and Max Nettle put on 1 run together, and no pair put on more."),
                template("best_over", "Over 1 brought 1 run, and no other over brought more."),
                template("top_batter", "Lou Maple made 0 runs from 0 balls, and nobody made more."));
    }

    @Test
    void theTurningPointIsTheWicketAfterWhichTheScoringSlowedDown() throws Exception {
        for (int i = 0; i < 12; i++) {
            bowl(runs(2));
        }
        bowlWicket(); // Asa
        for (int i = 0; i < 12; i++) {
            bowl(runs(0));
        }
        bowlWickets(9);
        assertThat(waitForSummary(1).highlights()).containsExactly(
                template("best_bowler", "Val Willow took 5 wickets for 0 runs, and nobody did better."),
                template("turning_point", "When Asa Birch was out, the scoring slowed down, from 24 runs in the 12 "
                        + "balls before to 0 runs in the 12 balls after."),
                template("top_batter", "Asa Birch made 12 runs from 7 balls, and nobody made more."));
    }

    @Test
    void theFactsAgreeWithTheScorecard() {
        for (int i = 0; i < 5; i++) {
            bowl(runs(1), runs(4), WIDE, runs(3), new Delivery(6, 1, ExtraType.NOBALL, null), runs(2),
                    new Delivery(0, 4, ExtraType.LEGBYE, null), runs(6));
            bowlWicket();
        }
        InningsFacts facts = InningsFacts.of(ballsOfInnings1());
        BattingCard top = state().firstInnings().batting().stream()
                .max((a, b) -> Integer.compare(a.runs(), b.runs())).orElseThrow();
        assertThat(facts.topBatter().runs()).isEqualTo(top.runs());
        assertThat(facts.total().runs()).isEqualTo(state().firstInnings().runs());
        assertThat(state().firstInnings().bowling()).anyMatch(bowler ->
                bowler.name().equals(facts.bestBowler().name()) && bowler.runs() == facts.bestBowler().runs()
                        && bowler.wickets() == facts.bestBowler().wickets());
    }

    private List<Ball> ballsOfInnings1() {
        return matches.findBallsOfRun(SANDBOX, state().run(), Long.MAX_VALUE);
    }

    @Test
    void oneInningsNeverGetsTwoSummaries() throws Exception {
        pandasAllOutFor26();
        InningsSummary summary = waitForSummary(1);
        int run = state().run();

        // As if two app instances and a restart all tried to make it again.
        InningsSummarizer other = new InningsSummarizer(matches, summaries, writer, feeds, publisher, json);
        List<Thread> threads = new ArrayList<>();
        for (InningsSummarizer one : List.of(summarizer, other, summarizer, other)) {
            threads.add(Thread.startVirtualThread(() -> one.summarize(SANDBOX, run, 1)));
        }
        for (Thread thread : threads) {
            thread.join();
        }
        assertThat(summaries.insert(summary)).isFalse();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM innings_summaries WHERE match_id = ? AND run = ?",
                Integer.class, SANDBOX, run)).isEqualTo(1);
    }

    @Test
    void aSummaryThatWasLostInACrashIsMadeAtTheNextStart() throws Exception {
        pandasAllOutFor26();
        InningsSummary summary = waitForSummary(1);
        jdbc.update("DELETE FROM innings_summaries WHERE match_id = ? AND run = ?", SANDBOX, state().run());

        summarizer.summarizeNewestFinishedInnings();
        assertThat(waitForSummary(1)).isEqualTo(summary);
    }

    @Test
    void aSummaryLostInACrashOfAnotherInstanceIsMadeAfterTheNextOver() throws Exception {
        pandasAllOutFor26();
        InningsSummary summary = waitForSummary(1);
        jdbc.update("DELETE FROM innings_summaries WHERE match_id = ? AND run = ?", SANDBOX, state().run());

        // This instance did not bowl the end of innings 1. It only sees the first over of innings 2.
        bowl(runs(0), runs(0), runs(0), runs(0), runs(0), runs(0));
        assertThat(waitForSummary(1)).isEqualTo(summary);
    }

    @Test
    void theEndpointIsPublicAndReturnsTheNewestLast() throws Exception {
        pandasAllOutFor26();
        InningsSummary first = waitForSummary(1);
        bowl(runs(6), runs(6), runs(6), runs(6), runs(6));
        InningsSummary second = waitForSummary(2);

        List<InningsSummary> answer = http.get().uri("/api/matches/sandbox/summary").exchange()
                .expectStatus().isOk().expectBody(SummariesResponse.class).returnResult().getResponseBody()
                .summaries();
        assertThat(answer).hasSizeLessThanOrEqualTo(10).endsWith(first, second);

        http.get().uri("/api/matches/nope/summary").exchange()
                .expectStatus().isNotFound().expectBody().jsonPath("$.error").isEqualTo("MATCH_NOT_FOUND");
    }

    private static HighlightLine template(String kind, String text) {
        return new HighlightLine(kind, text, "template");
    }

    /** The summary of this innings of the current run. It is made on another thread. */
    private InningsSummary waitForSummary(int innings) throws InterruptedException {
        int run = state().run();
        for (int i = 0; i < 100; i++) {
            for (InningsSummary summary : summaries.newest(SANDBOX, 2)) {
                if (summary.run() == run && summary.innings() == innings) {
                    return summary;
                }
            }
            Thread.sleep(50);
        }
        throw new AssertionError("No summary for innings " + innings);
    }
}
