package com.krikbuzz.summary;

import static java.util.Comparator.comparing;
import static java.util.Comparator.reverseOrder;

import com.krikbuzz.match.Ball;
import com.krikbuzz.match.ScoreInfo;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * What can be told about one finished innings. Every number is counted from its stored balls.
 *
 * @param bestBowler   null if no bowler took a wicket
 * @param turningPoint null if the innings has none, for example because it was very short
 */
record InningsFacts(ScoreInfo total, Batter topBatter, Bowler bestBowler, Over bestOver,
                    Partnership biggestPartnership, TurningPoint turningPoint) {

    static final int BALLS_AROUND_WICKET = 12;

    record Batter(String name, int runs, int balls) {
    }

    record Bowler(String name, int wickets, int runs) {
    }

    record Over(int number, int runs) {
    }

    record Partnership(String first, String second, int runs) {
    }

    /** The runs of the 12 balls before this wicket and of the 12 balls after it. */
    record TurningPoint(String playerOut, int runsBefore, int runsAfter) {

        int drop() {
            return runsBefore - runsAfter;
        }
    }

    /** All balls of one innings, oldest first. There must be at least one. */
    static InningsFacts of(List<Ball> balls) {
        return new InningsFacts(balls.getLast().score(), topBatter(balls), bestBowler(balls), bestOver(balls),
                biggestPartnership(balls), turningPoint(balls));
    }

    /** The most runs, and with equal runs the fewest balls. min() keeps the earlier one if both are equal. */
    private static Batter topBatter(List<Ball> balls) {
        Map<String, Batter> batters = new LinkedHashMap<>();
        for (Ball ball : balls) {
            Batter old = batters.getOrDefault(ball.batter(), new Batter(ball.batter(), 0, 0));
            int faced = "wide".equals(ball.extraType()) ? 0 : 1;
            batters.put(old.name(), new Batter(old.name(), old.runs() + ball.runsBat(), old.balls() + faced));
        }
        return batters.values().stream()
                .min(comparing(Batter::runs, reverseOrder()).thenComparing(Batter::balls)).orElseThrow();
    }

    /** The most wickets, and with equal wickets the fewest runs. */
    private static Bowler bestBowler(List<Ball> balls) {
        Map<String, Bowler> bowlers = new LinkedHashMap<>();
        for (Ball ball : balls) {
            Bowler old = bowlers.getOrDefault(ball.bowler(), new Bowler(ball.bowler(), 0, 0));
            // The same rules as in ScoreEngine: a run out, byes and leg byes do not count for the bowler.
            int wicket = ball.wicket() != null && !ball.wicket().kind().equals("run_out") ? 1 : 0;
            boolean byes = "bye".equals(ball.extraType()) || "legbye".equals(ball.extraType());
            bowlers.put(old.name(), new Bowler(old.name(), old.wickets() + wicket,
                    old.runs() + (byes ? 0 : ball.runs())));
        }
        Bowler best = bowlers.values().stream()
                .min(comparing(Bowler::wickets, reverseOrder()).thenComparing(Bowler::runs)).orElseThrow();
        return best.wickets() == 0 ? null : best;
    }

    /** The over that brought the batting team the most runs. */
    private static Over bestOver(List<Ball> balls) {
        Map<Integer, Integer> runsOfOver = new LinkedHashMap<>();
        for (Ball ball : balls) {
            runsOfOver.merge(ball.over(), ball.runs(), Integer::sum);
        }
        return runsOfOver.entrySet().stream().map(entry -> new Over(entry.getKey(), entry.getValue()))
                .min(comparing(Over::runs, reverseOrder())).orElseThrow();
    }

    /** A partnership goes on up to and including the ball with the wicket. Extras count too. */
    private static Partnership biggestPartnership(List<Ball> balls) {
        List<Partnership> all = new ArrayList<>();
        Ball first = balls.getFirst();
        int runs = 0;
        for (Ball ball : balls) {
            if (first == null) {
                first = ball;
            }
            runs += ball.runs();
            if (ball.wicket() != null || ball == balls.getLast()) {
                all.add(new Partnership(first.batter(), first.nonStriker(), runs));
                first = null;
                runs = 0;
            }
        }
        return all.stream().min(comparing(Partnership::runs, reverseOrder())).orElseThrow();
    }

    /**
     * The wicket after which the scoring slowed down the most. Only wickets with 12 balls before and after them
     * are compared, because with fewer balls the numbers would say nothing.
     */
    private static TurningPoint turningPoint(List<Ball> balls) {
        TurningPoint best = null;
        for (int i = BALLS_AROUND_WICKET; i + BALLS_AROUND_WICKET < balls.size(); i++) {
            if (balls.get(i).wicket() != null) {
                TurningPoint point = new TurningPoint(balls.get(i).wicket().playerOut(),
                        runsOf(balls.subList(i - BALLS_AROUND_WICKET, i)),
                        runsOf(balls.subList(i + 1, i + 1 + BALLS_AROUND_WICKET)));
                if (point.drop() > 0 && (best == null || point.drop() > best.drop())) {
                    best = point;
                }
            }
        }
        return best;
    }

    private static int runsOf(List<Ball> balls) {
        return balls.stream().mapToInt(Ball::runs).sum();
    }
}
