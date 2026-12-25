package com.krikbuzz.match;

import com.krikbuzz.scoring.BowlingCard;
import com.krikbuzz.scoring.Overs;

public record BowlerLine(String name, String overs, int runs, int wickets, double economy) {

    static BowlerLine of(BowlingCard card) {
        return new BowlerLine(card.name(), Overs.text(card.legalBalls()), card.runs(), card.wickets(),
                Overs.runsPerOver(card.runs(), card.legalBalls()));
    }
}
