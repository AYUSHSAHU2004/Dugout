package com.krikbuzz.match;

import java.util.ArrayList;
import java.util.List;

/** The overs of one innings that have at least one ball, oldest first. target is null in innings 1. */
public record InningsOvers(int innings, String battingTeam, Integer target, List<OverSummary> overs) {

    /** balls: all balls of this innings, oldest first. May be empty. */
    static InningsOvers of(int innings, String battingTeam, Integer target, List<Ball> balls) {
        List<OverSummary> overs = new ArrayList<>();
        // The score at the end of the over before.
        int runsBefore = 0;
        int wicketsBefore = 0;
        int legalBalls = 0;
        int extras = 0;
        for (int i = 0; i < balls.size(); i++) {
            Ball ball = balls.get(i);
            legalBalls += ball.legal() ? 1 : 0;
            extras += ball.extras();
            boolean lastOfOver = i == balls.size() - 1 || balls.get(i + 1).over() != ball.over();
            if (lastOfOver) {
                // Runs and wickets come from the score that the engine stored with the ball. So they always
                // agree with the scorecard, also in the cases where the engine has a rule of its own.
                int runs = ball.score().runs();
                int wickets = ball.score().wickets();
                overs.add(new OverSummary(ball.over(), runs - runsBefore, wickets - wicketsBefore, extras,
                        legalBalls, runs, wickets));
                runsBefore = runs;
                wicketsBefore = wickets;
                legalBalls = 0;
                extras = 0;
            }
        }
        return new InningsOvers(innings, battingTeam, target, overs);
    }
}
