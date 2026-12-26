package com.krikbuzz.match;

import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Phase;
import com.krikbuzz.scoring.ScoreEngine;

public record OverRef(int run, int innings, int over) {

    public static final int LAST_OVER = ScoreEngine.BALLS_PER_INNINGS / 6;

    /** The next over that has not started, which is the one fans can predict now. */
    static OverRef next(MatchState state) {
        OverRef firstOfNextRun = new OverRef(state.run() + 1, 1, 1);
        if (state.phase() == Phase.COMPLETE) {
            return firstOfNextRun;
        }
        if (state.thisOver().isEmpty()) {
            return new OverRef(state.run(), state.innings(), state.currentOver());
        }
        if (state.currentOver() < LAST_OVER) {
            return new OverRef(state.run(), state.innings(), state.currentOver() + 1);
        }
        return state.innings() == 1 ? new OverRef(state.run(), 2, 1) : firstOfNextRun;
    }
}
