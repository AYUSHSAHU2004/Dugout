package com.krikbuzz.match;

import com.krikbuzz.scoring.MatchState;

/** A row of the matches table. */
public record MatchRow(String id, String title, String teamA, String teamB, long lastSeq, MatchState state) {
}
