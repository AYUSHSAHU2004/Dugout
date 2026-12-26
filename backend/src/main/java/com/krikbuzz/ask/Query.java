package com.krikbuzz.ask;

import java.util.EnumSet;
import java.util.List;
import java.util.Set;

/**
 * What a question means. Everything except the intent is null if the question does not name it.
 * player and team are words of the question itself, for example ["zayd"], and never words of the LLM.
 */
record Query(Intent intent, List<String> player, List<String> team, Integer innings, Integer over) {

    static final Set<Intent> ABOUT_A_PLAYER = EnumSet.of(Intent.BATTER_STATS, Intent.BOWLER_STATS);
    private static final Set<Intent> ABOUT_AN_OVER = EnumSet.of(Intent.SCORE, Intent.OVER_RUNS);
    // These are always about this moment, so there is no answer for "the partnership in innings 1".
    private static final Set<Intent> ABOUT_NOW =
            EnumSet.of(Intent.LAST_BALLS, Intent.PARTNERSHIP, Intent.CURRENT_PLAYERS);

    /** false if the question names something that the answer would silently ignore. */
    boolean fits() {
        return (player == null || ABOUT_A_PLAYER.contains(intent))
                && (over == null || ABOUT_AN_OVER.contains(intent))
                && (innings == null || !ABOUT_NOW.contains(intent));
    }
}
