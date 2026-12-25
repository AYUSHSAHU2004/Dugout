package com.krikbuzz.scoring;

import java.util.List;

/** The scorecard of one innings. The lists hold only players who have come in to bat or bowled. */
public record InningsScore(int runs, int wickets, int legalBalls, int extras,
                           List<BattingCard> batting, List<BowlingCard> bowling) {

    public InningsScore {
        batting = List.copyOf(batting);
        bowling = List.copyOf(bowling);
    }

    /** 76 legal balls are 12 full overs and 4 balls: "12.4". This is text to show, never a number to divide by. */
    public String oversText() {
        return legalBalls / 6 + "." + legalBalls % 6;
    }

    /** Runs per 6 legal balls, rounded to 2 decimals. */
    public double runRate() {
        if (legalBalls == 0) {
            return 0;
        }
        return Math.round(runs * 6 * 100.0 / legalBalls) / 100.0;
    }
}
