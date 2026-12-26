package com.krikbuzz.commentary;

import com.krikbuzz.match.TestBalls;
import java.util.Comparator;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

/**
 * Every situation that the ball generator can produce, with the zones that can come with it. Instead of a list
 * that somebody must keep up to date, this bowls so many balls that even the rarest situation comes up.
 * The rarest has a chance of about 1 in 8000, so in 100,000 balls it comes about 12 times.
 */
final class AllSituations {

    private static final int BALLS = 100_000;

    private AllSituations() {
    }

    static Map<Situation, Set<String>> withZones() {
        Map<Situation, Set<String>> situations = new TreeMap<>(Comparator.comparing(Situation::key));
        TestBalls.bowl(BALLS, 1, ball ->
                situations.computeIfAbsent(Situation.of(ball), s -> new TreeSet<>()).add(ball.zone()));
        return situations;
    }
}
