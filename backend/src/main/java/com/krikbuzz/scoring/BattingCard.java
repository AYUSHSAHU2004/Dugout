package com.krikbuzz.scoring;

/** howOut is null while the batter is not out. */
public record BattingCard(String name, int runs, int balls, int fours, int sixes, String howOut) {
}
