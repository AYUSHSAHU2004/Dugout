package com.krikbuzz.summary;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.llm.FakeLlmClient;
import com.krikbuzz.llm.LlmException.Reason;
import com.krikbuzz.llm.LlmSettings;
import com.krikbuzz.llm.TestLlm;
import com.krikbuzz.match.Ball;
import com.krikbuzz.match.ScoreInfo;
import com.krikbuzz.match.TestBalls;
import com.krikbuzz.summary.InningsFacts.Batter;
import com.krikbuzz.summary.InningsFacts.Bowler;
import com.krikbuzz.summary.InningsFacts.Over;
import com.krikbuzz.summary.InningsFacts.Partnership;
import com.krikbuzz.summary.InningsFacts.TurningPoint;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

/** What the AI may and may not write. Without Spring and without a database. */
class SummaryWriterTest {

    private static final List<String> PLAYERS = List.of("Asa Birch", "Ben Cedar", "Sam Teasel", "Tom Ulmus");
    private static final List<Highlight> HIGHLIGHTS = Highlight.pickThree(new InningsFacts(
            new ScoreInfo("Paper Pandas", 150, 7, "20.0", 7.5, null),
            new Batter("Asa Birch", 45, 30), new Bowler("Sam Teasel", 3, 17), new Over(5, 14),
            new Partnership("Asa Birch", "Ben Cedar", 39), new TurningPoint("Ben Cedar", 25, 9)));
    private static final Highlight BATTER = HIGHLIGHTS.getFirst();

    private final JsonMapper json = new JsonMapper();
    private final FakeLlmClient client = new FakeLlmClient();
    private final SummaryWriter writer = writer(TestLlm.SETTINGS);

    private SummaryWriter writer(LlmSettings settings) {
        return new SummaryWriter(TestLlm.service(client, settings), json);
    }

    private static List<HighlightLine> templates() {
        return HIGHLIGHTS.stream().map(one -> new HighlightLine(one.kind(), one.sentence(), "template")).toList();
    }

    @Test
    void theTemplatesOfTheThreeBestHighlights() {
        assertThat(templates()).extracting(HighlightLine::text).containsExactly(
                "Asa Birch made 45 runs from 30 balls, and nobody made more.",
                "Sam Teasel took 3 wickets for 17 runs, and nobody did better.",
                "When Ben Cedar was out, the scoring slowed down, from 25 runs in the 12 balls "
                        + "before to 9 runs in the 12 balls after.");
    }

    @Test
    void goodSentencesAreUsed() {
        Map<String, String> good = Map.of(
                "top_batter", "What a knock! Asa Birch lit up the evening with 45 runs from just 30 balls.",
                "best_bowler", "Sam Teasel was a constant threat, taking 3 wickets for 17 runs.",
                "turning_point", "The mood changed with Ben Cedar gone, and the scoring fell from 25 runs in the "
                        + "12 balls before to 9 runs in the 12 balls after.");
        client.alwaysAnswer(json.writeValueAsString(good));

        List<HighlightLine> lines = writer.write(HIGHLIGHTS, PLAYERS, true);
        assertThat(lines).isEqualTo(HIGHLIGHTS.stream()
                .map(one -> new HighlightLine(one.kind(), good.get(one.kind()), "ai")).toList());
        // The AI gets only these three highlights.
        assertThat(client.requests).hasSize(1);
        assertThat(client.requests.getFirst().user()).contains("45 runs").doesNotContain("150", "14 runs");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            // Invented numbers
            "Asa Birch made 45 runs from 30 balls with 7 boundaries.",
            "Asa Birch made 46 runs from 30 balls.",
            "Asa Birch made 145 runs from 30 balls.",
            "Asa Birch made 45 runs from 30 balls, a strike rate of 150.",
            "Asa Birch made 45 runs from 30 balls with three sixes.",
            "Asa Birch made 45 runs from 30 balls, just short of fifty.",
            "Asa Birch made 45 runs from 30 balls in the first innings.",
            // The right numbers in the wrong places
            "Asa Birch made 30 runs from 45 balls.",
            // Wrong names
            "Ben Cedar made 45 runs from 30 balls.",
            "Virat Kohli made 45 runs from 30 balls.",
            "Birch made 45 runs from 30 balls.",
            "Asa Birch made 45 runs from 30 balls against Tom Ulmus.",
            "Asa Birch made 45 runs from 30 balls, more than ben.",
            "Kohli would be proud: Asa Birch made 45 runs from 30 balls.",
            "Asa Birch made 45 runs from 30 balls for the Pandas.",
            // Things that nobody told it
            "Asa Birch made 45 runs from 30 balls and won the match.",
            "Asa Birch made 45 runs from 30 balls before he was out.",
            "Asa Birch made 45 runs from 30 balls, the best batting of the match.",
            "Asa Birch struck 45 runs from 30 balls, the highest total.",
            // Missing facts, and no sentence
            "Asa Birch made 45 runs.", "Great innings!", "", "<b>Asa Birch</b> made 45 runs from 30 balls."
    })
    void aBadSentenceIsReplacedByTheTemplateAndTheOthersStay(String bad) {
        String good = "Sam Teasel was superb, with 3 wickets for 17 runs.";
        client.alwaysAnswer(json.writeValueAsString(Map.of("top_batter", bad, "best_bowler", good)));

        List<HighlightLine> lines = writer.write(HIGHLIGHTS, PLAYERS, true);
        assertThat(lines.get(0)).isEqualTo(new HighlightLine("top_batter", BATTER.sentence(), "template"));
        assertThat(lines.get(1)).isEqualTo(new HighlightLine("best_bowler", good, "ai"));
        assertThat(lines.get(2)).isEqualTo(templates().get(2));
    }

    /** The first one came from the real model. */
    @ParameterizedTest
    @ValueSource(strings = {
            "After Ben Cedar was out, runs fell to 25 runs in the 12 balls before and 9 runs in the 12 balls after.",
            "Ben Cedar was out, and it went from 9 runs in the 12 balls before to 25 runs in the 12 balls after."
    })
    void theNumbersOfTheTurningPointCannotBeMixedUp(String bad) {
        assertThat(SentenceCheck.problem(bad, HIGHLIGHTS.get(2), PLAYERS)).isEqualTo("a fact is missing");
    }

    @ParameterizedTest
    @ValueSource(strings = {"not json", "[]", "5", "null", "\"text\"", "{\"top_batter\":5}",
            "{\"top_batter\":{\"text\":\"x\"}}", "{\"top_batter\":", "{\"allow\":true}"})
    void garbageGivesTemplates(String garbage) {
        client.alwaysAnswer(garbage);
        assertThat(writer.write(HIGHLIGHTS, PLAYERS, true)).isEqualTo(templates());
        assertThat(client.requests).hasSize(1);
    }

    @Test
    void anErrorOfTheProviderGivesTemplates() {
        client.alwaysFail(Reason.TIMEOUT);
        assertThat(writer.write(HIGHLIGHTS, PLAYERS, true)).isEqualTo(templates());
    }

    @Test
    void withoutFansKeyOrBudgetNothingIsCalled() {
        assertThat(writer.write(HIGHLIGHTS, PLAYERS, false)).isEqualTo(templates());
        for (LlmSettings settings : List.of(TestLlm.settings("", 100, 100), TestLlm.settings("key", 0, 100),
                TestLlm.settings("key", 100, 0))) {
            assertThat(writer(settings).write(HIGHLIGHTS, PLAYERS, true)).isEqualTo(templates());
        }
        assertThat(client.requests).isEmpty();
    }

    @Test
    void theHourlyBudgetAllowsOneCallAndThenTemplates() {
        SummaryWriter limited = writer(new LlmSettings("http://llm.invalid", "key", "model", "", 8, 4, 30));
        limited.write(HIGHLIGHTS, PLAYERS, true);
        assertThat(limited.write(HIGHLIGHTS, PLAYERS, true)).isEqualTo(templates());
        assertThat(client.requests).hasSize(1);
    }

    /** 200 innings from the real generator: always 3 different highlights, and our own sentences pass the check. */
    @Test
    void everyInningsHasThreeDifferentHighlights() {
        List<Ball> all = new ArrayList<>();
        TestBalls.bowl(25_000, 7, all::add);
        Map<String, List<Ball>> byInnings = all.stream()
                .collect(Collectors.groupingBy(ball -> ball.run() + "." + ball.innings()));
        assertThat(byInnings).hasSizeGreaterThan(200);
        for (List<Ball> balls : byInnings.values()) {
            List<Highlight> highlights = Highlight.pickThree(InningsFacts.of(balls));
            assertThat(highlights).extracting(Highlight::kind).hasSize(3).doesNotHaveDuplicates();
            for (Highlight one : highlights) {
                assertThat(SentenceCheck.problem(one.sentence(), one, PLAYERS)).as(one.sentence()).isNull();
            }
        }
    }
}
