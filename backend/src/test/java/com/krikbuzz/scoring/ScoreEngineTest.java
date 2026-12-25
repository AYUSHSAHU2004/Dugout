package com.krikbuzz.scoring;

import static com.krikbuzz.scoring.TestMatch.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/** One test for each scoring rule. */
class ScoreEngineTest {

    // ---- extras ----

    @Test
    void wideIsOneRunButNotALegalBallOrABallFaced() {
        MatchState state = play(newMatch(), wide(1));

        assertThat(state.currentScore().runs()).isEqualTo(1);
        assertThat(state.currentScore().extras()).isEqualTo(1);
        assertThat(state.currentScore().oversText()).isEqualTo("0.0");
        assertThat(batting(state, "A1")).isEqualTo(new BattingCard("A1", 0, 0, 0, 0, null));
        assertThat(state.thisOver()).hasSize(1);
    }

    @Test
    void noBallIsOneRunAndABallFacedButNotALegalBall() {
        MatchState state = play(newMatch(), noBall(4));

        assertThat(state.currentScore().runs()).isEqualTo(5);
        assertThat(state.currentScore().extras()).isEqualTo(1);
        assertThat(state.currentScore().legalBalls()).isZero();
        assertThat(batting(state, "A1")).isEqualTo(new BattingCard("A1", 4, 1, 1, 0, null));
    }

    @Test
    void byesAndLegByesCountForTheTeamButNotForBatterOrBowler() {
        MatchState state = play(newMatch(), bye(2), legBye(4));

        assertThat(state.currentScore().runs()).isEqualTo(6);
        assertThat(state.currentScore().extras()).isEqualTo(6);
        assertThat(state.currentScore().legalBalls()).isEqualTo(2);
        assertThat(batting(state, "A1")).isEqualTo(new BattingCard("A1", 0, 2, 0, 0, null));
        assertThat(bowling(state, "B7")).isEqualTo(new BowlingCard("B7", 2, 0, 0));
    }

    @Test
    void widesAndNoBallsAreChargedToTheBowler() {
        MatchState state = play(newMatch(), wide(3), noBall(6));

        assertThat(bowling(state, "B7")).isEqualTo(new BowlingCard("B7", 0, 10, 0));
    }

    // ---- overs and run rate ----

    @Test
    void oversTextComesFromLegalBalls() {
        assertThat(scoreOf(0, 76).oversText()).isEqualTo("12.4");
        assertThat(scoreOf(0, 0).oversText()).isEqualTo("0.0");
        assertThat(scoreOf(0, 5).oversText()).isEqualTo("0.5");
        assertThat(scoreOf(0, 6).oversText()).isEqualTo("1.0");
        assertThat(scoreOf(0, 120).oversText()).isEqualTo("20.0");
    }

    @Test
    void runRateUsesLegalBalls() {
        // 98 * 6 / 76 = 7.736..., while the wrong 98 / 12.4 would be 7.90.
        assertThat(scoreOf(98, 76).runRate()).isEqualTo(7.74);
        assertThat(scoreOf(10, 6).runRate()).isEqualTo(10.0);
        assertThat(scoreOf(5, 0).runRate()).isEqualTo(0.0);
    }

    // ---- strike and bowlers ----

    @Test
    void strikeRotatesOnOddRunsOnly() {
        assertThat(play(newMatch(), bat(1)).striker()).isEqualTo("A2");
        assertThat(play(newMatch(), bat(2)).striker()).isEqualTo("A1");
        assertThat(play(newMatch(), bat(3)).striker()).isEqualTo("A2");
        assertThat(play(newMatch(), bat(4)).striker()).isEqualTo("A1");
        assertThat(play(newMatch(), legBye(1)).striker()).isEqualTo("A2");
    }

    @Test
    void penaltyRunDoesNotRotateTheStrike() {
        assertThat(play(newMatch(), wide(1)).striker()).isEqualTo("A1");
        assertThat(play(newMatch(), noBall(0)).striker()).isEqualTo("A1");
        // The batters really ran once on these.
        assertThat(play(newMatch(), wide(2)).striker()).isEqualTo("A2");
        assertThat(play(newMatch(), noBall(1)).striker()).isEqualTo("A2");
    }

    @Test
    void strikeRotatesAtTheEndOfTheOver() {
        MatchState afterFiveBalls = repeat(newMatch(), 5, dot());
        assertThat(afterFiveBalls.striker()).isEqualTo("A1");

        MatchState overEnd = play(afterFiveBalls, dot());
        assertThat(overEnd.striker()).isEqualTo("A2");
        assertThat(overEnd.nonStriker()).isEqualTo("A1");
        assertThat(overEnd.thisOver()).isEmpty();

        // A single on the last ball rotates twice, so the same batter keeps the strike.
        assertThat(play(afterFiveBalls, bat(1)).striker()).isEqualTo("A1");
    }

    @Test
    void wideAndNoBallMakeTheOverLonger() {
        MatchState state = play(repeat(newMatch(), 5, dot()), wide(1), noBall(0));

        assertThat(state.thisOver()).hasSize(7);
        assertThat(state.overRuns()).isEqualTo(2);
        assertThat(state.bowler()).isEqualTo("B7");
        assertThat(play(state, dot()).bowler()).isEqualTo("B8");
    }

    @Test
    void nobodyBowlsTwoOversInARowOrMoreThanFour() {
        MatchState state = newMatch();
        List<String> bowlers = new ArrayList<>();
        for (int over = 0; over < 19; over++) {
            bowlers.add(state.bowler());
            state = repeat(state, 6, dot());
        }
        bowlers.add(state.bowler());
        state = repeat(state, 6, dot());

        for (int over = 1; over < 20; over++) {
            assertThat(bowlers.get(over)).isNotEqualTo(bowlers.get(over - 1));
        }
        assertThat(state.firstInnings().bowling()).hasSize(5).allMatch(card -> card.legalBalls() == 24);
    }

    @Test
    void teamWithFourBowlersIsRefused() {
        assertThatThrownBy(() -> new Team("Short", TEAM_A.players(), TEAM_A.bowlers().subList(0, 4)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    // ---- wickets ----

    @Test
    void wicketIsCreditedToTheBowlerAndTheNextBatterFaces() {
        MatchState state = play(newMatch(), caught("A1", "B3"));

        assertThat(state.currentScore().wickets()).isEqualTo(1);
        assertThat(batting(state, "A1").howOut()).isEqualTo("c B3 b B7");
        assertThat(bowling(state, "B7").wickets()).isEqualTo(1);
        assertThat(state.striker()).isEqualTo("A3");
        assertThat(state.nonStriker()).isEqualTo("A2");
        assertThat(state.nextBatter()).isEqualTo(3);
    }

    @Test
    void runOutIsNotCreditedToTheBowler() {
        MatchState state = play(newMatch(), runOut(0, "A2", "B4"));

        assertThat(state.currentScore().wickets()).isEqualTo(1);
        assertThat(bowling(state, "B7").wickets()).isZero();
        assertThat(batting(state, "A2").howOut()).isEqualTo("run out (B4)");
        // The striker faced the ball, and the new batter takes the place of A2.
        assertThat(batting(state, "A1").balls()).isEqualTo(1);
        assertThat(batting(state, "A2").balls()).isZero();
        assertThat(state.striker()).isEqualTo("A1");
        assertThat(state.nonStriker()).isEqualTo("A3");
    }

    @Test
    void runsCompletedBeforeARunOutCount() {
        MatchState state = play(newMatch(), runOut(1, "A1", "B4"));

        assertThat(state.currentScore().runs()).isEqualTo(1);
        assertThat(batting(state, "A1")).isEqualTo(new BattingCard("A1", 1, 1, 0, 0, "run out (B4)"));
        assertThat(state.striker()).isEqualTo("A2");
        assertThat(state.nonStriker()).isEqualTo("A3");
    }

    @Test
    void impossibleBallsAreRefused() {
        List<Runnable> impossible = List.of(
                () -> new Delivery(1, 1, ExtraType.WIDE, null),
                () -> new Delivery(0, 0, ExtraType.WIDE, null),
                () -> new Delivery(0, 1, null, null),
                () -> new Delivery(0, 1, ExtraType.WIDE, new Wicket("A1", WicketKind.BOWLED, null)),
                () -> new Delivery(0, 1, ExtraType.NOBALL, new Wicket("A1", WicketKind.CAUGHT, "B1")),
                () -> new Delivery(1, 0, null, new Wicket("A1", WicketKind.BOWLED, null)),
                () -> new Wicket("A1", WicketKind.CAUGHT, null),
                () -> play(newMatch(), bowled("A2")),
                () -> play(newMatch(), runOut(0, "A5", "B1")));

        assertThat(impossible).allSatisfy(ball ->
                assertThatThrownBy(ball::run).isInstanceOf(IllegalArgumentException.class));
    }

    // ---- end of an innings and of the match ----

    @Test
    void inningsEndsAtTenWickets() {
        MatchState state = newMatch();
        for (int wicket = 0; wicket < 9; wicket++) {
            state = play(state, bowled(state.striker()));
        }
        assertThat(state.innings()).isEqualTo(1);

        state = play(state, bowled(state.striker()));

        assertThat(state.innings()).isEqualTo(2);
        assertThat(state.firstInnings().wickets()).isEqualTo(10);
        // Bowled out in 1.4 overs, so the second over ended early.
        assertThat(state.firstInnings().oversText()).isEqualTo("1.4");
        assertThat(state.thisOver()).isEmpty();
    }

    @Test
    void inningsEndsAt120LegalBallsAndTheOtherTeamBats() {
        MatchState state = play(repeat(newMatch(), 119, bat(2)), wide(1));
        assertThat(state.innings()).isEqualTo(1);

        state = play(state, dot());

        assertThat(state.innings()).isEqualTo(2);
        assertThat(state.phase()).isEqualTo(Phase.LIVE);
        assertThat(state.firstInnings().legalBalls()).isEqualTo(120);
        assertThat(state.target()).isEqualTo(240);
        assertThat(state.striker()).isEqualTo("B1");
        assertThat(state.nonStriker()).isEqualTo("B2");
        assertThat(state.bowler()).isEqualTo("A7");
        assertThat(state.secondInnings().runs()).isZero();
    }

    @Test
    void matchStopsAsSoonAsTheTargetIsReached() {
        MatchState state = play(chasing(9), bat(4), bat(4), bat(1));
        assertThat(state.phase()).isEqualTo(Phase.LIVE);

        // Scores are level. Even a wide wins it, in the middle of the over.
        state = play(state, wide(1));

        assertThat(state.phase()).isEqualTo(Phase.COMPLETE);
        assertThat(state.result()).isEqualTo("Team B won by 10 wickets");
        assertThat(state.secondInnings().oversText()).isEqualTo("0.3");
        assertThat(state.thisOver()).hasSize(4);

        MatchState finished = state;
        assertThatThrownBy(() -> play(finished, dot())).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void wicketAfterTheWinningRunDoesNotCount() {
        MatchState state = play(chasing(0), runOut(1, "B1", "A4"));

        assertThat(state.result()).isEqualTo("Team B won by 10 wickets");
        assertThat(state.secondInnings().wickets()).isZero();
        assertThat(batting(state, "B1").howOut()).isNull();
    }

    @Test
    void teamBattingFirstWinsByRuns() {
        MatchState state = repeat(chasing(20), 119, dot());

        assertThat(play(state, dot()).result()).isEqualTo("Team A won by 20 runs");
        assertThat(play(repeat(chasing(1), 119, dot()), dot()).result()).isEqualTo("Team A won by 1 run");
    }

    @Test
    void tieIsAValidResult() {
        MatchState state = play(chasing(6), bat(6));
        assertThat(state.phase()).isEqualTo(Phase.LIVE);

        state = repeat(state, 119, dot());

        assertThat(state.phase()).isEqualTo(Phase.COMPLETE);
        assertThat(state.result()).isEqualTo("Match tied");
    }

    @Test
    void applyNeverChangesTheOldState() {
        MatchState before = play(newMatch(), bat(4));

        MatchState once = play(before, caught("A1", "B3"));
        MatchState again = play(before, caught("A1", "B3"));

        assertThat(before).isEqualTo(play(newMatch(), bat(4)));
        assertThat(once).isEqualTo(again);
    }

    private static InningsScore scoreOf(int runs, int legalBalls) {
        return new InningsScore(runs, 0, legalBalls, 0, List.of(), List.of());
    }
}
