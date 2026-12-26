package com.krikbuzz.prediction;

import java.time.Instant;

/**
 * A row of the predictions table.
 *
 * @param status   open, scored or void
 * @param points   null while open, 0 if void
 * @param overRuns runs the over brought, null unless scored
 */
public record Prediction(long id, String matchId, int run, int innings, int over, String bucket,
                         String status, Integer points, Integer overRuns, Instant createdAt) {
}
