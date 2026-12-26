package com.krikbuzz.prediction;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;

/** me is the caller's own row. It is left out without a token, and for a fan who has no scored prediction yet. */
public record Leaderboard(List<LeaderboardRow> leaderboard,
                          @JsonInclude(JsonInclude.Include.NON_NULL) LeaderboardRow me) {
}
