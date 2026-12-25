package com.krikbuzz.scoring;

/** The two numbers that are worked out from legal balls, for a team or for a bowler. */
public final class Overs {

    private Overs() {
    }

    /** 76 legal balls are 12 full overs and 4 balls: "12.4". This is text to show, never a number to divide by. */
    public static String text(int legalBalls) {
        return legalBalls / 6 + "." + legalBalls % 6;
    }

    /** Runs per 6 legal balls, rounded to 2 decimals. */
    public static double runsPerOver(int runs, int legalBalls) {
        if (legalBalls == 0) {
            return 0;
        }
        return Math.round(runs * 6 * 100.0 / legalBalls) / 100.0;
    }
}
