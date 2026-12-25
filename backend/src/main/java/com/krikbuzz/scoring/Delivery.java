package com.krikbuzz.scoring;

/**
 * What happened on one ball. The fields mean the same as in the ball JSON.
 * extras includes the 1 penalty run, so a plain wide is runsBat 0, extras 1, WIDE.
 */
public record Delivery(int runsBat, int extras, ExtraType extraType, Wicket wicket) {

    public Delivery {
        if (runsBat < 0 || runsBat > 6) {
            throw new IllegalArgumentException("runsBat must be 0 to 6");
        }
        if (extraType == null && extras != 0) {
            throw new IllegalArgumentException("extras need an extraType");
        }
        if (extraType != null && extras < 1) {
            throw new IllegalArgumentException(extraType + " needs at least 1 extra");
        }
        if (runsBat > 0 && extraType != null && extraType != ExtraType.NOBALL) {
            throw new IllegalArgumentException("The bat cannot score on a " + extraType);
        }
        if (wicket != null && wicket.kind() != WicketKind.RUN_OUT) {
            checkBatterCanBeOut(extraType, wicket.kind());
            if (runsRun(runsBat, extras, extraType) > 0) {
                throw new IllegalArgumentException("Only a run out can happen after runs were completed");
            }
        }
    }

    private static void checkBatterCanBeOut(ExtraType extraType, WicketKind kind) {
        boolean possibleOnWide = kind == WicketKind.STUMPED || kind == WicketKind.HIT_WICKET;
        if (extraType == ExtraType.NOBALL || (extraType == ExtraType.WIDE && !possibleOnWide)) {
            throw new IllegalArgumentException("A batter cannot be out " + kind + " on a " + extraType);
        }
    }

    private static int runsRun(int runsBat, int extras, ExtraType extraType) {
        int penalty = extraType == ExtraType.WIDE || extraType == ExtraType.NOBALL ? 1 : 0;
        return runsBat + extras - penalty;
    }

    /** A legal ball counts towards the 6 balls of the over. */
    public boolean legal() {
        return extraType != ExtraType.WIDE && extraType != ExtraType.NOBALL;
    }

    /** Everything the team gets from this ball. */
    public int runs() {
        return runsBat + extras;
    }

    /** Runs without the penalty run. Boundaries are 4 or 6, which are even, so they never change the strike. */
    public int runsRun() {
        return runsRun(runsBat, extras, extraType);
    }

    /** Byes and leg byes are not the bowler's fault. */
    public int runsChargedToBowler() {
        return extraType == ExtraType.BYE || extraType == ExtraType.LEGBYE ? 0 : runs();
    }
}
