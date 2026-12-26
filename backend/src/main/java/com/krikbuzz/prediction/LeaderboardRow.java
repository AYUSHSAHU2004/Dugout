package com.krikbuzz.prediction;

public record LeaderboardRow(int rank, long userId, String name, int points, int exact, int played) {
}
