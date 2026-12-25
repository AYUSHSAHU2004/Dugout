package com.krikbuzz.scoring;

import java.util.List;

/**
 * Everything about a match between two balls. It never changes: each ball produces a new MatchState.
 * striker, nonStriker and bowler are the players for the NEXT ball.
 *
 * @param run        loop number of the match
 * @param innings    1 or 2
 * @param target     runs needed to win, null in innings 1
 * @param thisOver   balls bowled so far in the current over, empty when the next ball starts an over
 * @param nextBatter position in the batting order of the next player to come in
 * @param result     null until the match is complete
 */
public record MatchState(int run, int innings, Team battingFirst, Team battingSecond,
                         InningsScore firstInnings, InningsScore secondInnings, Integer target,
                         String striker, String nonStriker, String bowler,
                         List<Delivery> thisOver, int nextBatter, Phase phase, String result) {

    public MatchState {
        thisOver = List.copyOf(thisOver);
    }

    public Team battingTeam() {
        return innings == 1 ? battingFirst : battingSecond;
    }

    public Team bowlingTeam() {
        return innings == 1 ? battingSecond : battingFirst;
    }

    public InningsScore currentScore() {
        return innings == 1 ? firstInnings : secondInnings;
    }

    /** The over being bowled, or about to start. The first over is 1. */
    public int currentOver() {
        int legalInThisOver = (int) thisOver.stream().filter(Delivery::legal).count();
        return (currentScore().legalBalls() - legalInThisOver) / 6 + 1;
    }

    /** All runs in the current over, including extras. */
    public int overRuns() {
        return thisOver.stream().mapToInt(Delivery::runs).sum();
    }
}
