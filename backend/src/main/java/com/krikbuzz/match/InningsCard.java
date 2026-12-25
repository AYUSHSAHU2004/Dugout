package com.krikbuzz.match;

import com.krikbuzz.scoring.BattingCard;
import com.krikbuzz.scoring.InningsScore;
import java.util.List;

public record InningsCard(int innings, String battingTeam, int runs, int wickets, String overs, double runRate,
                          int extras, List<BattingCard> batting, List<BowlerLine> bowling) {

    static InningsCard of(int innings, String battingTeam, InningsScore score) {
        return new InningsCard(innings, battingTeam, score.runs(), score.wickets(), score.oversText(),
                score.runRate(), score.extras(), score.batting(),
                score.bowling().stream().map(BowlerLine::of).toList());
    }
}
