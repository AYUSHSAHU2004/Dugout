package com.krikbuzz.scoring;

/** fielder is null when nobody else was involved, for example when the batter is bowled. */
public record Wicket(String playerOut, WicketKind kind, String fielder) {

    public Wicket {
        if (playerOut == null || kind == null) {
            throw new IllegalArgumentException("A wicket needs a player and a kind");
        }
        boolean needsFielder = kind == WicketKind.CAUGHT || kind == WicketKind.STUMPED || kind == WicketKind.RUN_OUT;
        if (needsFielder && fielder == null) {
            throw new IllegalArgumentException(kind + " needs a fielder");
        }
    }
}
