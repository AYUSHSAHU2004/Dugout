package com.krikbuzz.summary;

import static java.util.Comparator.comparing;
import static java.util.Comparator.reverseOrder;

import com.krikbuzz.summary.InningsFacts.Batter;
import com.krikbuzz.summary.InningsFacts.Bowler;
import com.krikbuzz.summary.InningsFacts.Over;
import com.krikbuzz.summary.InningsFacts.Partnership;
import com.krikbuzz.summary.InningsFacts.TurningPoint;
import java.util.ArrayList;
import java.util.List;

/**
 * One thing worth telling about an innings.
 *
 * @param interest 2 = outstanding, 1 = normal, 0 = nothing happened
 * @param sentence the template sentence. It is true as it stands, also if two players are equal.
 * @param facts    the names and numbers. A sentence by the AI must contain all of them exactly like this.
 */
record Highlight(String kind, int interest, String sentence, List<String> facts) {

    /**
     * The 3 most interesting ones, each of another kind. sorted() keeps the order of equal ones, so the same
     * innings always gives the same 3. There are always enough, because every innings has a batter, an over and
     * a partnership.
     */
    static List<Highlight> pickThree(InningsFacts innings) {
        List<Highlight> all = new ArrayList<>();
        all.add(of(innings.topBatter()));
        if (innings.bestBowler() != null) {
            all.add(of(innings.bestBowler()));
        }
        if (innings.turningPoint() != null) {
            all.add(of(innings.turningPoint()));
        }
        all.add(of(innings.biggestPartnership()));
        all.add(of(innings.bestOver()));
        return all.stream().sorted(comparing(Highlight::interest, reverseOrder())).limit(3).toList();
    }

    private static Highlight of(Batter batter) {
        String runs = count(batter.runs(), "run");
        String balls = count(batter.balls(), "ball");
        return new Highlight("top_batter", interest(batter.runs(), 30),
                batter.name() + " made " + runs + " from " + balls + ", and nobody made more.",
                List.of(batter.name(), runs, balls));
    }

    private static Highlight of(Bowler bowler) {
        String wickets = count(bowler.wickets(), "wicket");
        String runs = count(bowler.runs(), "run");
        return new Highlight("best_bowler", interest(bowler.wickets(), 3),
                bowler.name() + " took " + wickets + " for " + runs + ", and nobody did better.",
                List.of(bowler.name(), wickets, runs));
    }

    private static Highlight of(Over over) {
        String number = "Over " + over.number();
        String runs = count(over.runs(), "run");
        return new Highlight("best_over", interest(over.runs(), 15),
                number + " brought " + runs + ", and no other over brought more.", List.of(number, runs));
    }

    private static Highlight of(Partnership pair) {
        String runs = count(pair.runs(), "run");
        return new Highlight("partnership", interest(pair.runs(), 40),
                pair.first() + " and " + pair.second() + " put on " + runs + " together, and no pair put on more.",
                List.of(pair.first(), pair.second(), runs));
    }

    private static Highlight of(TurningPoint point) {
        // Both numbers are one fact, so that the AI cannot mix them up.
        String around = " in the " + InningsFacts.BALLS_AROUND_WICKET + " balls ";
        String change = "from " + count(point.runsBefore(), "run") + around + "before to "
                + count(point.runsAfter(), "run") + around + "after";
        return new Highlight("turning_point", interest(point.drop(), 10),
                "When " + point.playerOut() + " was out, the scoring slowed down, " + change + ".",
                List.of(point.playerOut(), change));
    }

    private static int interest(int number, int outstanding) {
        if (number >= outstanding) {
            return 2;
        }
        return number > 0 ? 1 : 0;
    }

    private static String count(int number, String word) {
        return number + " " + word + (number == 1 ? "" : "s");
    }
}
