package com.krikbuzz.ask;

import static com.krikbuzz.ask.Text.count;
import static com.krikbuzz.ask.Text.twoDecimals;

import com.krikbuzz.ask.Snapshot.Innings;
import com.krikbuzz.match.Ball;
import com.krikbuzz.match.ScoreInfo;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Overs;
import com.krikbuzz.scoring.ScoreEngine;
import java.util.ArrayList;
import java.util.List;

/** Answers about the teams. "covered" are the innings that the question is about, oldest first. */
final class ScoreAnswers {

    private ScoreAnswers() {
    }

    static String score(Snapshot now, List<Innings> covered) {
        List<String> lines = new ArrayList<>();
        if (now.matchOver()) {
            lines.add(now.state().result() + ".");
        }
        // The innings being played comes first.
        for (Innings innings : covered.reversed()) {
            String score = innings.score().runs() + "/" + innings.score().wickets();
            String overs = innings.score().oversText() + " overs";
            if (innings.finished()) {
                lines.add(innings.batting().name() + " made " + score + " in " + overs + ".");
            } else {
                String chasing = innings.number() == 2 ? ", chasing " + now.state().target() : "";
                lines.add(innings.batting().name() + " are " + score + " after " + overs + chasing + ".");
            }
        }
        return String.join(" ", lines);
    }

    static String scoreAfterOver(Snapshot now, List<Innings> covered, int over) {
        List<String> lines = new ArrayList<>();
        for (Innings innings : covered) {
            List<Ball> balls = now.ballsOf(innings).stream().filter(ball -> ball.over() == over).toList();
            if (balls.stream().filter(Ball::legal).count() < 6) {
                lines.add("Over " + over + " of innings " + innings.number() + " has not been completed.");
            } else {
                ScoreInfo score = balls.getLast().score();
                lines.add(score.battingTeam() + " were " + score.runs() + "/" + score.wickets()
                        + " after over " + over + " of innings " + innings.number() + ".");
            }
        }
        return String.join(" ", lines);
    }

    static String runRate(List<Innings> covered) {
        List<String> lines = new ArrayList<>();
        for (Innings innings : covered.reversed()) {
            lines.add(innings.batting().name() + (innings.finished() ? " scored " : " are scoring ")
                    + twoDecimals(innings.score().runRate()) + " runs an over in innings " + innings.number() + ".");
        }
        return String.join(" ", lines);
    }

    static String requiredRate(Snapshot now) {
        MatchState state = now.state();
        if (state.target() == null) {
            return "There is no required rate yet, because the chase has not begun.";
        }
        if (now.matchOver()) {
            return "Nothing more is required, because the match is over. " + state.result() + ".";
        }
        int runs = state.target() - state.secondInnings().runs();
        int balls = ScoreEngine.BALLS_PER_INNINGS - state.secondInnings().legalBalls();
        return state.battingSecond().name() + " need " + count(runs, "run") + " from " + count(balls, "ball")
                + ", which is " + twoDecimals(Overs.runsPerOver(runs, balls)) + " an over.";
    }

    static String target(Snapshot now) {
        MatchState state = now.state();
        if (state.target() == null) {
            return "There is no target yet, because innings 1 is still being played.";
        }
        return "The target " + (now.matchOver() ? "was " : "is ") + state.target() + " for "
                + state.battingSecond().name() + ", because " + state.battingFirst().name() + " made "
                + state.firstInnings().runs() + ".";
    }

    static String extras(Snapshot now, List<Innings> covered) {
        List<String> lines = new ArrayList<>();
        for (Innings innings : covered) {
            List<Ball> balls = now.ballsOf(innings);
            lines.add(innings.batting().name() + " got " + count(innings.score().extras(), "extra") + " in innings "
                    + innings.number() + " (wides " + extrasOf(balls, "wide") + ", no-balls "
                    + extrasOf(balls, "noball") + ", byes " + extrasOf(balls, "bye") + ", leg byes "
                    + extrasOf(balls, "legbye") + ").");
        }
        return String.join(" ", lines);
    }

    private static int extrasOf(List<Ball> balls, String type) {
        return balls.stream().filter(ball -> type.equals(ball.extraType())).mapToInt(Ball::extras).sum();
    }

    static String result(Snapshot now) {
        String before = resultOfRunBefore(now);
        String current = now.matchOver()
                ? now.state().result() + "."
                : "This match is still in progress. " + score(now, now.innings());
        return before == null ? current : current + " Before this one, the previous match ended: " + before + ".";
    }

    /** The state of the run before is gone, but its last ball still has the final score and the target. */
    private static String resultOfRunBefore(Snapshot now) {
        Ball last = now.lastBallOfRunBefore();
        if (last == null || last.score().target() == null) {
            return null;
        }
        String second = last.score().battingTeam();
        String first = second.equals(now.match().teamA()) ? now.match().teamB() : now.match().teamA();
        return ScoreEngine.resultText(first, second, last.score().target() - 1,
                last.score().runs(), last.score().wickets());
    }
}
