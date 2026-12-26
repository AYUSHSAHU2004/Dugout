package com.krikbuzz.prediction;

import java.util.List;

/** One fan's newest predictions, and the totals over all of that fan's predictions in the match. */
public record MyPredictions(List<Prediction> predictions, int points, int exact, int played) {
}
