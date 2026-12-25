package com.krikbuzz.scoring;

import static com.krikbuzz.scoring.TestMatch.TEAM_A;
import static com.krikbuzz.scoring.TestMatch.TEAM_B;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** Plays 500 random matches and checks after every ball that the numbers agree with each other. */
class RandomMatchesTest {

    @Test
    void scorecardAlwaysAddsUp() {
        int allOut = 0;
        int fullOvers = 0;
        int chased = 0;
        int defended = 0;

        for (int seed = 0; seed < 500; seed++) {
            Random random = new Random(seed);
            // From 2% to 20% wickets, so there are both long and short matches. This comes from the seed
            // because the first number of new Random(seed) is almost the same for all small seeds.
            double wicketChance = 0.02 * (1 + seed % 10);
            MatchState state = ScoreEngine.start(seed, TEAM_A, TEAM_B);

            while (state.phase() == Phase.LIVE) {
                MatchState before = state;
                state = ScoreEngine.apply(state, randomBall(state, random, wicketChance));
                String where = "seed " + seed + ", innings " + before.innings();

                check(where, state.firstInnings());
                check(where, state.secondInnings());
                if (state.phase() == Phase.LIVE) {
                    assertThat(state.striker()).as(where).isNotEqualTo(state.nonStriker());
                    boolean newOver = state.innings() == before.innings() && state.thisOver().isEmpty();
                    assertThat(state.bowler().equals(before.bowler())).as(where)
                            .isEqualTo(state.innings() == before.innings() && !newOver);
                }
            }

            int first = state.firstInnings().runs();
            int second = state.secondInnings().runs();
            assertThat(state.target()).isEqualTo(first + 1);
            assertThat(state.result()).startsWith(
                    second > first ? "Team B won" : second < first ? "Team A won" : "Match tied");

            allOut += state.firstInnings().wickets() == 10 ? 1 : 0;
            fullOvers += state.firstInnings().legalBalls() == 120 ? 1 : 0;
            chased += second > first ? 1 : 0;
            defended += second < first ? 1 : 0;
        }

        // Make sure the random matches really reached every kind of ending.
        assertThat(List.of(allOut, fullOvers, chased, defended)).allMatch(count -> count >= 50);
    }

    private void check(String where, InningsScore score) {
        int batterRuns = score.batting().stream().mapToInt(BattingCard::runs).sum();
        int bowlerBalls = score.bowling().stream().mapToInt(BowlingCard::legalBalls).sum();
        long battersOut = score.batting().stream().filter(card -> card.howOut() != null).count();
        int bowlerWickets = score.bowling().stream().mapToInt(BowlingCard::wickets).sum();
        long runOuts = score.batting().stream()
                .filter(card -> card.howOut() != null && card.howOut().startsWith("run out")).count();

        assertThat(score.runs()).as(where).isEqualTo(batterRuns + score.extras());
        assertThat(bowlerBalls).as(where).isEqualTo(score.legalBalls());
        assertThat(score.wickets()).as(where).isBetween(0, 10);
        assertThat(score.legalBalls()).as(where).isBetween(0, 120);

        assertThat(battersOut).as(where).isEqualTo(score.wickets());
        assertThat(bowlerWickets + runOuts).as(where).isEqualTo(score.wickets());
        assertThat(score.bowling()).as(where).allMatch(card -> card.legalBalls() <= 24);
        Set<String> names = new HashSet<>(score.batting().stream().map(BattingCard::name).toList());
        assertThat(names).as(where).hasSameSizeAs(score.batting());
    }

    private Delivery randomBall(MatchState state, Random random, double wicketChance) {
        if (random.nextDouble() < wicketChance) {
            return randomWicket(state, random);
        }
        return switch (random.nextInt(12)) {
            case 0 -> new Delivery(0, 1 + random.nextInt(5), ExtraType.WIDE, null);
            case 1 -> new Delivery(random.nextInt(7), 1, ExtraType.NOBALL, null);
            case 2 -> new Delivery(0, 1 + random.nextInt(4), ExtraType.BYE, null);
            case 3 -> new Delivery(0, 1 + random.nextInt(4), ExtraType.LEGBYE, null);
            default -> new Delivery(random.nextInt(7), 0, null, null);
        };
    }

    private Delivery randomWicket(MatchState state, Random random) {
        String fielder = state.bowlingTeam().players().get(random.nextInt(11));
        return switch (random.nextInt(4)) {
            case 0 -> {
                String out = random.nextBoolean() ? state.striker() : state.nonStriker();
                yield new Delivery(random.nextInt(3), 0, null, new Wicket(out, WicketKind.RUN_OUT, fielder));
            }
            case 1 -> new Delivery(0, 1, ExtraType.WIDE, new Wicket(state.striker(), WicketKind.STUMPED, fielder));
            case 2 -> new Delivery(0, 0, null, new Wicket(state.striker(), WicketKind.CAUGHT, fielder));
            default -> new Delivery(0, 0, null, new Wicket(state.striker(), WicketKind.LBW, null));
        };
    }
}
