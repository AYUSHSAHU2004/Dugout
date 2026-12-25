package com.krikbuzz.match;

import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Phase;
import com.krikbuzz.scoring.ScoreEngine;

public record OverRef(int innings, int over) {

    private static final int LAST_OVER = ScoreEngine.BALLS_PER_INNINGS / 6;

    /** The next over that has not started, which is the one fans can predict now. */
    static OverRef next(MatchState state) {
        if (state.phase() == Phase.COMPLETE) {
            // The next ball starts the next run.
            return new OverRef(1, 1);
        }
        if (state.thisOver().isEmpty()) {
            return new OverRef(state.innings(), state.currentOver());
        }
        if (state.currentOver() < LAST_OVER) {
            return new OverRef(state.innings(), state.currentOver() + 1);
        }
        return state.innings() == 1 ? new OverRef(2, 1) : new OverRef(1, 1);
    }
}
