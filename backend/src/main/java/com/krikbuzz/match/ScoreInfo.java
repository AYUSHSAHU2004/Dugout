package com.krikbuzz.match;

import com.krikbuzz.scoring.InningsScore;

/** The "score" part of the ball JSON. */
public record ScoreInfo(String battingTeam, int runs, int wickets, String overs, double runRate, Integer target) {

    static ScoreInfo of(String battingTeam, InningsScore score, Integer target) {
        return new ScoreInfo(battingTeam, score.runs(), score.wickets(), score.oversText(), score.runRate(), target);
    }
}
