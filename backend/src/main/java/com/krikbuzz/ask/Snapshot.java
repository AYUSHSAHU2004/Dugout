package com.krikbuzz.ask;

import com.krikbuzz.match.Ball;
import com.krikbuzz.match.MatchRow;
import com.krikbuzz.scoring.BattingCard;
import com.krikbuzz.scoring.InningsScore;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Phase;
import com.krikbuzz.scoring.Team;
import java.util.List;

/**
 * All data for one answer, as it was right after one ball.
 *
 * @param balls               the balls of the current run up to match.lastSeq(), oldest first
 * @param lastBallOfRunBefore null if there was no run before, or if its balls are deleted
 */
record Snapshot(MatchRow match, List<Ball> balls, Ball lastBallOfRunBefore) {

    /** One innings that has begun. finished means that no more balls will be bowled in it. */
    record Innings(int number, Team batting, Team bowling, InningsScore score, boolean finished) {

        BattingCard battingCard(String player) {
            return score.batting().stream().filter(card -> card.name().equals(player)).findFirst().orElse(null);
        }
    }

    MatchState state() {
        return match.state();
    }

    boolean matchOver() {
        return state().phase() == Phase.COMPLETE;
    }

    /** Innings 1 is over, and no ball of innings 2 has been bowled. */
    boolean betweenInnings() {
        return state().innings() == 2 && balls.getLast().innings() == 1;
    }

    List<Innings> innings() {
        MatchState state = state();
        Innings first = new Innings(1, state.battingFirst(), state.battingSecond(), state.firstInnings(),
                state.innings() == 2);
        if (state.innings() == 1) {
            return List.of(first);
        }
        return List.of(first, new Innings(2, state.battingSecond(), state.battingFirst(), state.secondInnings(),
                matchOver()));
    }

    Innings currentInnings() {
        return innings().getLast();
    }

    List<Ball> ballsOf(Innings innings) {
        return balls.stream().filter(ball -> ball.innings() == innings.number()).toList();
    }

    /** Ends every answer, so that a fan knows which moment it is about. */
    String asOf() {
        if (matchOver()) {
            return "As of the end of the match.";
        }
        if (betweenInnings()) {
            return "As of the break between the innings.";
        }
        return "As of " + state().currentScore().oversText() + " overs, innings " + state().innings() + ".";
    }
}
