package com.krikbuzz.match;

import com.krikbuzz.scoring.MatchState;
import java.util.ArrayList;
import java.util.List;

/** striker, nonStriker and bowler are the players for the next ball. result is null until the match ends. */
public record MatchDetails(MatchSummary match, String result, String striker, String nonStriker, String bowler,
                           List<InningsCard> scorecard) {

    public static MatchDetails of(MatchRow match) {
        MatchState state = match.state();
        List<InningsCard> scorecard = new ArrayList<>();
        scorecard.add(InningsCard.of(1, state.battingFirst().name(), state.firstInnings()));
        if (state.innings() == 2) {
            scorecard.add(InningsCard.of(2, state.battingSecond().name(), state.secondInnings()));
        }
        return new MatchDetails(MatchSummary.of(match), state.result(),
                state.striker(), state.nonStriker(), state.bowler(), scorecard);
    }
}
