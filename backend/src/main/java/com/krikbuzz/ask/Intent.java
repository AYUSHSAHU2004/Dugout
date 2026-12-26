package com.krikbuzz.ask;

/** Everything "Ask the match" can answer. The LLM may only pick from this list. */
public enum Intent {
    SCORE,
    TOP_SCORER,
    TOP_WICKET_TAKER,
    BATTER_STATS,
    BOWLER_STATS,
    MOST_SIXES,
    MOST_FOURS,
    RUN_RATE,
    REQUIRED_RATE,
    TARGET,
    OVER_RUNS,
    BEST_OVER,
    LAST_BALLS,
    LAST_WICKET,
    FALL_OF_WICKETS,
    EXTRAS,
    PARTNERSHIP,
    CURRENT_PLAYERS,
    MATCH_RESULT,
    UNSUPPORTED
}
