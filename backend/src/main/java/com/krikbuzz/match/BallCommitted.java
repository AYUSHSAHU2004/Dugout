package com.krikbuzz.match;

import com.krikbuzz.prediction.OverResult;

/**
 * Published once a ball is safely in the database. overResult is null unless this ball ended an over.
 * inningsEnded is true for the last ball of innings 1 and of innings 2.
 */
public record BallCommitted(Ball ball, OverResult overResult, boolean inningsEnded) {
}
