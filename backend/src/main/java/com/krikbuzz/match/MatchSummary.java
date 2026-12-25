package com.krikbuzz.match;

import com.krikbuzz.scoring.MatchState;
import java.util.List;
import java.util.Locale;

public record MatchSummary(String id, String title, List<String> teams, String status, ScoreInfo score,
                           long lastSeq, int run, int innings, int currentOver, OverRef nextPrediction) {

    static MatchSummary of(MatchRow match) {
        MatchState state = match.state();
        return new MatchSummary(match.id(), match.title(), List.of(match.teamA(), match.teamB()),
                state.phase().name().toLowerCase(Locale.ROOT),
                ScoreInfo.of(state.battingTeam().name(), state.currentScore(), state.target()),
                match.lastSeq(), state.run(), state.innings(), state.currentOver(), OverRef.next(state));
    }
}
