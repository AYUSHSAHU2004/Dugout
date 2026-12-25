package com.krikbuzz.scoring;

import static com.krikbuzz.scoring.TestMatch.*;
import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** Two overs scored by hand on paper, then compared with the engine field by field. */
class TwoOverFixtureTest {

    @Test
    void engineMatchesTheHandScoredOvers() {
        // Over 1, bowler B7. A1 faces.                 team  what happens
        MatchState state = play(newMatch(),
                bat(1),                               //  1   A2 now faces
                bat(4),                               //  5
                wide(1),                              //  6   extra ball
                dot(),                                //  6
                legBye(1),                            //  7   A1 now faces
                caught("A1", "B3"),                   //  7   1 down, A3 comes in and faces
                bat(3));                              // 10   crossed, then the over ends, so A3 faces again

        assertThat(state.currentScore().runs()).isEqualTo(10);
        assertThat(state.currentScore().wickets()).isEqualTo(1);
        assertThat(state.currentScore().oversText()).isEqualTo("1.0");
        assertThat(state.striker()).isEqualTo("A3");
        assertThat(state.nonStriker()).isEqualTo("A2");
        assertThat(state.bowler()).isEqualTo("B8");

        // Over 2, bowler B8. A3 faces.
        state = play(state,
                noBall(6),                            // 17   extra ball
                bye(2),                               // 19
                wide(2),                              // 21   extra ball, ran one, A2 now faces
                runOut(1, "A3", "B5"),                // 22   A2 gets 1, 2 down, A4 comes in and faces
                dot(),                                // 22
                bat(2),                               // 24
                bowled("A4"),                         // 24   3 down, A5 comes in and faces
                bat(1));                              // 25   crossed, then the over ends, so A5 faces again

        InningsScore score = state.firstInnings();
        assertThat(state.run()).isEqualTo(1);
        assertThat(state.innings()).isEqualTo(1);
        assertThat(state.phase()).isEqualTo(Phase.LIVE);
        assertThat(state.target()).isNull();
        assertThat(state.result()).isNull();
        assertThat(state.striker()).isEqualTo("A5");
        assertThat(state.nonStriker()).isEqualTo("A2");
        assertThat(state.bowler()).isEqualTo("B9");
        assertThat(state.thisOver()).isEmpty();
        assertThat(state.overRuns()).isZero();
        assertThat(state.nextBatter()).isEqualTo(5);

        assertThat(score.runs()).isEqualTo(25);
        assertThat(score.wickets()).isEqualTo(3);
        assertThat(score.legalBalls()).isEqualTo(12);
        assertThat(score.extras()).isEqualTo(7);        // wides 1+2, no-ball 1, bye 2, leg bye 1
        assertThat(score.oversText()).isEqualTo("2.0");
        assertThat(score.runRate()).isEqualTo(12.5);

        assertThat(score.batting()).containsExactly(
                //              name  runs balls 4s 6s  how out
                new BattingCard("A1", 1, 2, 0, 0, "c B3 b B7"),
                new BattingCard("A2", 5, 4, 1, 0, null),
                new BattingCard("A3", 9, 3, 0, 1, "run out (B5)"),
                new BattingCard("A4", 2, 3, 0, 0, "b B8"),
                new BattingCard("A5", 1, 1, 0, 0, null));

        assertThat(score.bowling()).containsExactly(
                //              name  balls runs wickets
                new BowlingCard("B7", 6, 9, 1),
                new BowlingCard("B8", 6, 13, 1));

        assertThat(state.secondInnings()).isEqualTo(newMatch().secondInnings());
    }
}
