package com.krikbuzz.live;

import com.krikbuzz.prediction.LeaderboardRow;
import java.util.List;

public record LeaderboardMessage(String type, String matchId, List<LeaderboardRow> leaderboard) {
}
