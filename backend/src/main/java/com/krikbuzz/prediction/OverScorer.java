package com.krikbuzz.prediction;

import com.krikbuzz.scoring.Delivery;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Phase;
import org.springframework.stereotype.Component;

/** Gives out the points when an over ends. */
@Component
public class OverScorer {

    private final PredictionStore predictions;

    public OverScorer(PredictionStore predictions) {
        this.predictions = predictions;
    }

    /** Called for every ball, inside its transaction. Returns null while the over goes on. */
    public OverResult afterBall(String matchId, MatchState before, Delivery ball, MatchState after) {
        boolean inningsEnded = after.innings() != before.innings() || after.phase() == Phase.COMPLETE;
        if (!inningsEnded && !after.thisOver().isEmpty()) {
            return null;
        }
        // "before" does not include this last ball yet.
        int runs = before.overRuns() + ball.runs();
        String bucket = PredictionRules.bucketOf(runs);
        int run = before.run();
        int innings = before.innings();
        int over = before.currentOver();
        predictions.scoreOver(matchId, run, innings, over, runs, bucket);
        if (inningsEnded) {
            predictions.voidOversAfter(matchId, run, innings, over);
        }
        return new OverResult("over_result", matchId, run, innings, over, runs, bucket);
    }
}
