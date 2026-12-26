package com.krikbuzz.commentary;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.match.Ball;
import com.krikbuzz.match.TestBalls;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** The real bank.json with real generated balls. Needs no Spring and no Docker. */
class BankTest {

    private CommentaryBank bank;

    @BeforeEach
    void load() throws IOException {
        bank = new CommentaryBank(new JsonMapper());
    }

    @Test
    void everySituationHasAtLeast2ValidLinesAndNoOtherKeyExists() {
        Set<String> keys = new HashSet<>();
        List<String> refused = new ArrayList<>();
        for (Situation situation : AllSituations.withZones().keySet()) {
            // Checked as if no shot were known, so a general line that names one is refused.
            Situation general = new Situation(situation.outcome(), situation.runs(), "");
            keys.add(situation.key());
            if (keys.add(situation.generalKey())) {
                refused.addAll(refusedLines(general, situation.generalKey()));
            }
            refused.addAll(refusedLines(situation, situation.key()));
        }
        assertThat(refused).isEmpty();
        assertThat(keys.size()).isLessThanOrEqualTo(150);
        assertThat(bank.lines().keySet()).isEqualTo(keys);
    }

    private List<String> refusedLines(Situation situation, String key) {
        List<String> lines = bank.lines().get(key);
        assertThat(lines).as(key).hasSizeGreaterThanOrEqualTo(2).doesNotHaveDuplicates();
        List<String> refused = new ArrayList<>();
        for (String line : lines) {
            // Against an empty bank, because every line is already in the real one.
            String problem = BankGenerator.bankProblem(situation, line, Map.of());
            if (problem != null) {
                refused.add(problem + " | " + key + " | " + line);
            }
        }
        return refused;
    }

    @Test
    void all500BallsHaveALineWithoutAnOpenPlaceholder() {
        List<String> lines = new ArrayList<>();
        TestBalls.bowl(500, 7, ball -> {
            String line = bank.lineFor(ball);
            assertThat(line).as(ball.toString()).isNotBlank().doesNotContain("{", "}").doesNotContainPattern("\\d");
            lines.add(line);
        });
        assertThat(lines).hasSize(500);
    }

    /** A bank line is made only from the ball, so it must also pass the check for live lines. */
    @Test
    void everyFilledLinePassesTheCheckForLiveLines() {
        LiveLineCheck check = new LiveLineCheck(bank);
        TestBalls.bowl(3000, 8, ball -> {
            String line = bank.lineFor(ball);
            assertThat(check.problem(line, ball)).as(line + " " + ball).isNull();
        });
    }

    @Test
    void aLineComesAgainWithin20BallsOnlyIfAllOthersWereUsedToo() {
        Map<String, List<Integer>> usedAt = new HashMap<>(); // Situation -> numbers of its balls.
        Map<String, Integer> lastUse = new HashMap<>(); // Finished line without names -> number of its ball.
        TestBalls.bowl(2000, 9, ball -> {
            String key = Situation.of(ball).key();
            int number = (int) ball.seq();
            String template = LineTemplate.fromLine(bank.lineFor(ball), ball);
            List<Integer> earlier = usedAt.computeIfAbsent(key, k -> new ArrayList<>());
            long recentUses = earlier.stream().filter(n -> n >= number - 20).count();
            Integer last = lastUse.put(key + template, number);
            if (last != null && last >= number - 20) {
                assertThat(recentUses).as(key).isGreaterThanOrEqualTo(bank.lines().get(key).size());
            }
            earlier.add(number);
        });
    }

    @Test
    void anUnknownShotGetsAGeneralLineAndAnUnknownOutcomeNone() {
        List<Ball> balls = new ArrayList<>();
        TestBalls.bowl(1, 1, balls::add);
        String four = bank.lineFor(withRuns(balls.getFirst(), 4));
        assertThat(four).contains(balls.getFirst().batter()).containsIgnoringCase("four");
        assertThat(bank.lineFor(withRuns(balls.getFirst(), 5))).isNull();
    }

    private static Ball withRuns(Ball ball, int runs) {
        return new Ball(ball.type(), ball.matchId(), 1, 1, 1, 1, 1, true, ball.batter(), ball.nonStriker(),
                ball.bowler(), runs, 0, null, runs, null, "helicopter shot", "covers", ball.score(), null, null);
    }
}
