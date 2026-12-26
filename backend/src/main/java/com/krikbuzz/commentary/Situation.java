package com.krikbuzz.commentary;

import com.krikbuzz.match.Ball;

/**
 * What a commentary line has to describe. outcome is "runs", an extra type or a wicket kind, written as in
 * the ball JSON. runs is what the team got from the bat or from the extra, and 0 for a wicket.
 */
public record Situation(String outcome, int runs, String shot) {

    public static Situation of(Ball ball) {
        if (ball.wicket() != null) {
            return new Situation(ball.wicket().kind(), 0, ball.shot());
        }
        if (ball.extraType() == null) {
            return new Situation("runs", ball.runsBat(), ball.shot());
        }
        // A no-ball always adds 1. What the batter hit is what makes the difference.
        int runs = ball.extraType().equals("noball") ? ball.runsBat() : ball.extras();
        return new Situation(ball.extraType(), runs, ball.shot());
    }

    /** The name of this situation in bank.json, for example "runs 4 | late cut" or "caught | edge". */
    public String key() {
        return generalKey() + " | " + shot;
    }

    /** The name of the general lines for this outcome. They name no shot, so they fit every one. */
    String generalKey() {
        return isWicket() ? outcome : outcome + " " + runs;
    }

    boolean is(String wanted) {
        return outcome.equals(wanted);
    }

    boolean isWicket() {
        return switch (outcome) {
            case "runs", "wide", "noball", "bye", "legbye" -> false;
            default -> true;
        };
    }

    /** 5 is a wide that ran away to the boundary. */
    boolean reachedBoundary() {
        return runs >= 4;
    }
}
