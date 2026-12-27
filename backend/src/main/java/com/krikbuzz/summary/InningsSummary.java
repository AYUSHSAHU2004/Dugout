package com.krikbuzz.summary;

import java.util.List;

/**
 * Stored, sent over the WebSocket and returned by GET /summary, always in this form.
 * type is always "innings_summary", and afterSeq is the last ball of the innings.
 */
public record InningsSummary(String type, String matchId, int run, int innings, long afterSeq,
                             String battingTeam, int runs, int wickets, String overs, String outcome,
                             List<HighlightLine> highlights) {
}
