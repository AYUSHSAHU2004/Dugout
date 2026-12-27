package com.krikbuzz.match;

/**
 * One over. runs includes extras. legalBalls is less than 6 if the over is still going on or was cut short.
 * totalRuns and totalWickets are the score of the innings at the end of this over.
 */
public record OverSummary(int over, int runs, int wickets, int extras, int legalBalls,
                          int totalRuns, int totalWickets) {
}
