package com.krikbuzz.scoring;

import java.util.List;

/** Short names for building balls and matches in the scoring tests. */
final class TestMatch {

    // Players are A1 to A11 and B1 to B11. The last five of each team bowl.
    static final Team TEAM_A = team("Team A", "A");
    static final Team TEAM_B = team("Team B", "B");

    private TestMatch() {
    }

    private static Team team(String name, String p) {
        return new Team(name,
                List.of(p + 1, p + 2, p + 3, p + 4, p + 5, p + 6, p + 7, p + 8, p + 9, p + 10, p + 11),
                List.of(p + 7, p + 8, p + 9, p + 10, p + 11));
    }

    /** Team A bats first. A1 faces B7, and A2 is at the other end. */
    static MatchState newMatch() {
        return ScoreEngine.start(1, TEAM_A, TEAM_B);
    }

    static MatchState play(MatchState state, Delivery... balls) {
        for (Delivery ball : balls) {
            state = ScoreEngine.apply(state, ball);
        }
        return state;
    }

    static MatchState repeat(MatchState state, int times, Delivery ball) {
        for (int i = 0; i < times; i++) {
            state = ScoreEngine.apply(state, ball);
        }
        return state;
    }

    /** Team A made this many runs in 120 balls, and Team B is about to start. */
    static MatchState chasing(int firstInningsRuns) {
        MatchState state = newMatch();
        int left = firstInningsRuns;
        for (int ball = 0; ball < 120; ball++) {
            int runs = Math.min(left, 6);
            state = ScoreEngine.apply(state, bat(runs));
            left -= runs;
        }
        return state;
    }

    static Delivery bat(int runs) {
        return new Delivery(runs, 0, null, null);
    }

    static Delivery dot() {
        return bat(0);
    }

    static Delivery wide(int extras) {
        return new Delivery(0, extras, ExtraType.WIDE, null);
    }

    static Delivery noBall(int runsBat) {
        return new Delivery(runsBat, 1, ExtraType.NOBALL, null);
    }

    static Delivery bye(int runs) {
        return new Delivery(0, runs, ExtraType.BYE, null);
    }

    static Delivery legBye(int runs) {
        return new Delivery(0, runs, ExtraType.LEGBYE, null);
    }

    static Delivery bowled(String batter) {
        return new Delivery(0, 0, null, new Wicket(batter, WicketKind.BOWLED, null));
    }

    static Delivery caught(String batter, String fielder) {
        return new Delivery(0, 0, null, new Wicket(batter, WicketKind.CAUGHT, fielder));
    }

    static Delivery runOut(int runsBat, String batter, String fielder) {
        return new Delivery(runsBat, 0, null, new Wicket(batter, WicketKind.RUN_OUT, fielder));
    }

    static BattingCard batting(MatchState state, String name) {
        return state.currentScore().batting().stream().filter(c -> c.name().equals(name)).findFirst().orElseThrow();
    }

    static BowlingCard bowling(MatchState state, String name) {
        return state.currentScore().bowling().stream().filter(c -> c.name().equals(name)).findFirst().orElseThrow();
    }
}
