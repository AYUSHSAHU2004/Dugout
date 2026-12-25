package com.krikbuzz.scoring;

import java.util.List;

/** The scorecard of one innings. The lists hold only players who have come in to bat or bowled. */
public record InningsScore(int runs, int wickets, int legalBalls, int extras,
                           List<BattingCard> batting, List<BowlingCard> bowling) {

    public InningsScore {
        batting = List.copyOf(batting);
        bowling = List.copyOf(bowling);
    }

    public String oversText() {
        return Overs.text(legalBalls);
    }

    public double runRate() {
        return Overs.runsPerOver(runs, legalBalls);
    }
}
