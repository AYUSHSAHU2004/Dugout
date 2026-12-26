package com.krikbuzz.ask;

import static com.krikbuzz.ask.Text.count;

import com.krikbuzz.ask.Snapshot.Innings;
import com.krikbuzz.match.Ball;
import com.krikbuzz.match.OverRef;
import com.krikbuzz.scoring.BattingCard;
import com.krikbuzz.scoring.ScoreEngine;
import java.util.ArrayList;
import java.util.List;

/** Answers that need the single balls and not only the scorecard. */
final class BallAnswers {

    private static final int LAST_BALLS = 6;

    private BallAnswers() {
    }

    /** One over with at least one ball. */
    private record Over(int innings, int number, List<Ball> balls) {

        int runs() {
            return balls.stream().mapToInt(Ball::runs).sum();
        }

        boolean complete() {
            return balls.stream().filter(Ball::legal).count() == 6;
        }

        String describe() {
            long wickets = balls.stream().filter(ball -> ball.wicket() != null).count();
            return "Over " + number + " of innings " + innings + (complete() ? " had " : " has ")
                    + count(runs(), "run") + " and " + count((int) wickets, "wicket")
                    + (complete() ? "" : " from " + count(balls.size(), "ball"))
                    + ", bowled by " + balls.getFirst().bowler() + ".";
        }
    }

    private static List<Over> oversOf(Snapshot now, Innings innings) {
        List<Over> overs = new ArrayList<>();
        for (int number = 1; number <= OverRef.LAST_OVER; number++) {
            int wanted = number;
            List<Ball> balls = now.ballsOf(innings).stream().filter(ball -> ball.over() == wanted).toList();
            if (!balls.isEmpty()) {
                overs.add(new Over(innings.number(), number, balls));
            }
        }
        return overs;
    }

    static String over(Snapshot now, List<Innings> covered, int number) {
        List<String> lines = new ArrayList<>();
        for (Innings innings : covered) {
            lines.add(oversOf(now, innings).stream().filter(over -> over.number() == number)
                    .map(Over::describe).findFirst()
                    .orElse("Over " + number + " of innings " + innings.number() + " has not been bowled."));
        }
        return String.join(" ", lines);
    }

    /** "This over" and "the last over" sound alike, so this tells both while an over is being bowled. */
    static String latestOvers(Snapshot now, List<Innings> covered) {
        List<Over> overs = oversOf(now, covered.getLast());
        if (overs.isEmpty()) {
            overs = oversOf(now, now.innings().getFirst()); // The break. The last over was in innings 1.
        }
        Over latest = overs.getLast();
        if (latest.complete() || overs.size() == 1) {
            return latest.describe();
        }
        return latest.describe() + " " + overs.get(overs.size() - 2).describe();
    }

    static String bestOver(Snapshot now, List<Innings> covered, String where) {
        List<Over> all = covered.stream().flatMap(innings -> oversOf(now, innings).stream()).toList();
        int most = all.stream().mapToInt(Over::runs).max().orElse(0);
        List<String> top = all.stream().filter(over -> over.runs() == most).map(Over::describe).toList();
        return (top.size() == 1 ? "This over has the most runs " : "These overs have the most runs ") + where + ": "
                + String.join(" ", top);
    }

    static String lastBalls(Snapshot now) {
        List<Ball> balls = now.balls().subList(Math.max(0, now.balls().size() - LAST_BALLS), now.balls().size());
        return "The last " + (balls.size() == 1 ? "ball" : balls.size() + " balls, oldest first") + ": "
                + String.join(", ", balls.stream().map(BallAnswers::describe).toList()) + ".";
    }

    private static String describe(Ball ball) {
        if (ball.wicket() != null) {
            return ball.runs() == 0 ? "wicket" : "wicket and " + count(ball.runs(), "run");
        }
        if (ball.extraType() == null) {
            return ball.runs() == 0 ? "no run" : count(ball.runs(), "run");
        }
        String type = switch (ball.extraType()) {
            case "noball" -> "no-ball";
            case "legbye" -> "leg bye";
            default -> ball.extraType();
        };
        return type + " (" + count(ball.runs(), "run") + ")";
    }

    static String lastWicket(Snapshot now, List<Innings> covered, String where) {
        for (Innings innings : covered.reversed()) {
            List<Ball> wickets = wicketsOf(now, innings);
            if (!wickets.isEmpty()) {
                Ball ball = wickets.getLast();
                BattingCard card = innings.battingCard(ball.wicket().playerOut());
                return "The last wicket " + where + " was " + card.name() + ", out for " + card.runs() + ": "
                        + card.howOut() + ". That made it " + ball.score().runs() + "/" + ball.score().wickets()
                        + " after " + ball.score().overs() + " overs of innings " + innings.number() + ".";
            }
        }
        return "No wicket has fallen " + where + " yet.";
    }

    static String fallOfWickets(Snapshot now, Innings innings) {
        List<Ball> wickets = wicketsOf(now, innings);
        if (wickets.isEmpty()) {
            return "No wicket has fallen in innings " + innings.number() + " yet.";
        }
        List<String> falls = wickets.stream().map(ball -> ball.score().runs() + "/" + ball.score().wickets()
                + " " + ball.wicket().playerOut() + " (" + ball.score().overs() + " overs)").toList();
        return "Fall of wickets for " + innings.batting().name() + " in innings " + innings.number() + ": "
                + String.join(", ", falls) + ".";
    }

    private static List<Ball> wicketsOf(Snapshot now, Innings innings) {
        return now.ballsOf(innings).stream().filter(ball -> ball.wicket() != null).toList();
    }

    static String partnership(Snapshot now) {
        String pair = now.state().striker() + " and " + now.state().nonStriker();
        if (now.betweenInnings()) {
            return "There is no partnership yet. " + pair + " will open innings 2.";
        }
        Innings innings = now.currentInnings();
        if (innings.score().wickets() == ScoreEngine.MAX_WICKETS) {
            return "There is no partnership, because " + innings.batting().name() + " are all out.";
        }
        // The balls after the last wicket. The runs of a run out still belong to the pair before.
        List<Ball> balls = now.ballsOf(innings);
        List<Ball> wickets = wicketsOf(now, innings);
        if (!wickets.isEmpty()) {
            balls = balls.subList(balls.indexOf(wickets.getLast()) + 1, balls.size());
        }
        int runs = balls.stream().mapToInt(Ball::runs).sum();
        int legal = (int) balls.stream().filter(Ball::legal).count();
        return pair + (now.matchOver() ? " put on " : " have put on ") + count(runs, "run") + " from "
                + count(legal, "legal ball") + (now.matchOver() ? " and were still together at the end." : " so far.");
    }
}
