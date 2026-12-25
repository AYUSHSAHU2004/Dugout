package com.krikbuzz.match;

import com.krikbuzz.scoring.Delivery;
import com.krikbuzz.scoring.ExtraType;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Wicket;
import com.krikbuzz.scoring.WicketKind;
import java.util.List;
import java.util.Random;

/** Invents the next ball. The numbers below are chances out of 1000, close to a normal T20 match. */
public class DeliveryGenerator {

    // The sixth player of every team keeps wicket.
    private static final int WICKET_KEEPER = 5;

    private record Shot(String name, String zone) {
    }

    private static final List<Shot> DOTS = List.of(
            new Shot("defence", "pitch"), new Shot("defence", "mid-on"), new Shot("drive", "mid-off"),
            new Shot("push", "covers"), new Shot("cut", "point"), new Shot("play and miss", "keeper"));
    private static final List<Shot> RUNNING = List.of(
            new Shot("push", "covers"), new Shot("drive", "long-off"), new Shot("drive", "long-on"),
            new Shot("flick", "square leg"), new Shot("cut", "point"), new Shot("nudge", "midwicket"),
            new Shot("glance", "fine leg"), new Shot("steer", "third man"));
    private static final List<Shot> FOURS = List.of(
            new Shot("cover drive", "covers"), new Shot("straight drive", "straight"),
            new Shot("cut", "point"), new Shot("late cut", "third man"), new Shot("pull", "midwicket"),
            new Shot("flick", "square leg"), new Shot("sweep", "square leg"), new Shot("glance", "fine leg"));
    private static final List<Shot> SIXES = List.of(
            new Shot("lofted drive", "long-off"), new Shot("lofted drive", "long-on"),
            new Shot("lofted drive", "straight"), new Shot("slog sweep", "midwicket"),
            new Shot("pull", "square leg"), new Shot("hook", "fine leg"));
    private static final List<Shot> CATCHES = List.of(
            new Shot("lofted drive", "long-off"), new Shot("lofted drive", "long-on"),
            new Shot("slog sweep", "midwicket"), new Shot("pull", "square leg"),
            new Shot("cut", "point"), new Shot("drive", "covers"), new Shot("edge", "slip"));

    private final Random random;

    public DeliveryGenerator(Random random) {
        this.random = random;
    }

    public GeneratedBall next(MatchState state) {
        int roll = random.nextInt(1000);
        if (roll < 320) {
            return batted(0);
        } else if (roll < 685) {
            return batted(1);
        } else if (roll < 750) {
            return batted(2);
        } else if (roll < 755) {
            return batted(3);
        } else if (roll < 860) {
            return batted(4);
        } else if (roll < 905) {
            return batted(6);
        } else if (roll < 935) {
            return wide();
        } else if (roll < 940) {
            return noBall();
        } else if (roll < 945) {
            return new GeneratedBall(new Delivery(0, oneOf(1, 1, 2, 4), ExtraType.BYE, null), "play and miss", "keeper");
        } else if (roll < 957) {
            return new GeneratedBall(new Delivery(0, oneOf(1, 1, 1, 2, 4), ExtraType.LEGBYE, null),
                    "missed flick", "fine leg");
        }
        return wicket(state);
    }

    private GeneratedBall batted(int runs) {
        Shot shot = shotFor(runs);
        return new GeneratedBall(new Delivery(runs, 0, null, null), shot.name(), shot.zone());
    }

    private GeneratedBall wide() {
        // 5 is a wide that runs away to the boundary.
        int extras = oneOf(1, 1, 1, 1, 1, 1, 1, 1, 2, 5);
        return new GeneratedBall(new Delivery(0, extras, ExtraType.WIDE, null), "leave", "keeper");
    }

    private GeneratedBall noBall() {
        int runs = oneOf(0, 1, 1, 4, 6);
        Shot shot = shotFor(runs);
        return new GeneratedBall(new Delivery(runs, 1, ExtraType.NOBALL, null), shot.name(), shot.zone());
    }

    private Shot shotFor(int runs) {
        return switch (runs) {
            case 0 -> pick(DOTS);
            case 4 -> pick(FOURS);
            case 6 -> pick(SIXES);
            default -> pick(RUNNING);
        };
    }

    private GeneratedBall wicket(MatchState state) {
        String batter = state.striker();
        String keeper = state.bowlingTeam().players().get(WICKET_KEEPER);
        int roll = random.nextInt(100);
        if (roll < 60) {
            Shot shot = pick(CATCHES);
            return out(0, new Wicket(batter, WicketKind.CAUGHT, fielder(state)), shot.name(), shot.zone());
        } else if (roll < 78) {
            return out(0, new Wicket(batter, WicketKind.BOWLED, null), "missed drive", "stumps");
        } else if (roll < 87) {
            return out(0, new Wicket(batter, WicketKind.LBW, null), "missed flick", "pads");
        } else if (roll < 91) {
            return out(0, new Wicket(batter, WicketKind.STUMPED, keeper), "missed drive", "keeper");
        } else if (roll < 92) {
            return out(0, new Wicket(batter, WicketKind.HIT_WICKET, null), "pull", "stumps");
        }
        return runOut(state);
    }

    private GeneratedBall runOut(MatchState state) {
        String playerOut = random.nextBoolean() ? state.striker() : state.nonStriker();
        // With 1 run needed to win, a completed run would end the match before the run out.
        boolean oneRunWins = state.target() != null && state.currentScore().runs() + 1 >= state.target();
        int completedRuns = oneRunWins ? 0 : random.nextInt(2);
        Shot shot = pick(RUNNING);
        return out(completedRuns, new Wicket(playerOut, WicketKind.RUN_OUT, fielder(state)), shot.name(), shot.zone());
    }

    private GeneratedBall out(int runsBat, Wicket wicket, String shot, String zone) {
        return new GeneratedBall(new Delivery(runsBat, 0, null, wicket), shot, zone);
    }

    /** Any player of the bowling team except the bowler. */
    private String fielder(MatchState state) {
        List<String> others = state.bowlingTeam().players().stream()
                .filter(player -> !player.equals(state.bowler())).toList();
        return pick(others);
    }

    private <T> T pick(List<T> options) {
        return options.get(random.nextInt(options.size()));
    }

    private int oneOf(int... options) {
        return options[random.nextInt(options.length)];
    }
}
