package com.krikbuzz.prediction;

/** What a finished over brought. Sent to every fan exactly like this, so type is always "over_result". */
public record OverResult(String type, String matchId, int run, int innings, int over, int runs, String bucket) {
}
