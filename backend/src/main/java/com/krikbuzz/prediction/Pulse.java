package com.krikbuzz.prediction;

import java.util.Map;

/**
 * How all fans together picked for one over. Only counts, never who picked what.
 *
 * @param fans  all fans with a pick for this over
 * @param picks how many of them chose each bucket. All three buckets are in it, also with 0.
 */
public record Pulse(int run, int innings, int over, int fans, Map<String, Integer> picks) {
}
