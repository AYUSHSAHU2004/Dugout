package com.krikbuzz.prediction;

import com.krikbuzz.match.OverRef;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Phase;
import java.util.List;

/** Which overs are still open, and which bucket a number of runs falls into. */
final class PredictionRules {

    static final List<String> BUCKETS = List.of("0-5", "6-10", "11+");

    private PredictionRules() {
    }

    /** The run a prediction for this over belongs to, or null if the over is locked. */
    static Integer runFor(MatchState state, int innings, int over) {
        if (state.phase() == Phase.LIVE && !hasStarted(state, innings, over)) {
            return state.run();
        }
        boolean lastOverOrComplete = state.phase() == Phase.COMPLETE
                || (state.innings() == 2 && state.currentOver() == OverRef.LAST_OVER);
        if (lastOverOrComplete && innings == 1 && over == 1) {
            return state.run() + 1;
        }
        return null;
    }

    private static boolean hasStarted(MatchState state, int innings, int over) {
        if (innings != state.innings()) {
            // All of innings 1 is over once innings 2 has begun, even overs that were never bowled.
            return innings < state.innings();
        }
        if (over != state.currentOver()) {
            return over < state.currentOver();
        }
        // The first delivery starts the over, even if it is a wide.
        return !state.thisOver().isEmpty();
    }

    static String bucketOf(int runs) {
        if (runs <= 5) {
            return "0-5";
        }
        return runs <= 10 ? "6-10" : "11+";
    }
}
