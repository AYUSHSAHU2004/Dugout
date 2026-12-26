package com.krikbuzz.match;

import com.krikbuzz.prediction.OverResult;

/** Published once a ball is safely in the database. overResult is null unless this ball ended an over. */
public record BallCommitted(Ball ball, OverResult overResult) {
}
