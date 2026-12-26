package com.krikbuzz.ask;

import static com.krikbuzz.ask.Text.count;
import static com.krikbuzz.ask.Text.join;
import static com.krikbuzz.ask.Text.twoDecimals;

import com.krikbuzz.ask.Snapshot.Innings;
import com.krikbuzz.scoring.BattingCard;
import com.krikbuzz.scoring.BowlingCard;
import com.krikbuzz.scoring.InningsScore;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Overs;
import java.util.List;
import java.util.function.ToIntFunction;

/** Answers about players. "where" says what the answer covers, for example "in innings 1". */
final class PlayerAnswers {

    private PlayerAnswers() {
    }

    static String topScorer(List<Innings> covered, String where) {
        List<BattingCard> all = battingCards(covered);
        int most = most(all, BattingCard::runs);
        if (most == 0) {
            return "Nobody has scored a run off the bat " + where + " yet.";
        }
        List<BattingCard> top = all.stream().filter(card -> card.runs() == most).toList();
        if (top.size() > 1) {
            return names(top) + " are the top scorers " + where + " with " + count(most, "run") + " each.";
        }
        BattingCard card = top.getFirst();
        return card.name() + " is the top scorer " + where + " with " + count(card.runs(), "run")
                + " from " + count(card.balls(), "ball") + ".";
    }

    static String topWicketTaker(List<Innings> covered, String where) {
        List<BowlingCard> all = covered.stream().flatMap(innings -> innings.score().bowling().stream()).toList();
        int most = all.stream().mapToInt(BowlingCard::wickets).max().orElse(0);
        if (most == 0) {
            return "No bowler has taken a wicket " + where + " yet.";
        }
        List<BowlingCard> top = all.stream().filter(card -> card.wickets() == most).toList();
        if (top.size() > 1) {
            return join(top.stream().map(BowlingCard::name).toList()) + " have the most wickets " + where + ", "
                    + most + " each.";
        }
        return top.getFirst().name() + " has the most wickets " + where + ": " + figures(top.getFirst()) + ".";
    }

    /** word is "six" or "four", and hits reads that number from a card. */
    static String mostBoundaries(List<Innings> covered, String where, String word, ToIntFunction<BattingCard> hits) {
        List<BattingCard> all = battingCards(covered);
        int most = most(all, hits);
        if (most == 0) {
            return "Nobody has hit a " + word + " " + where + " yet.";
        }
        List<BattingCard> top = all.stream().filter(card -> hits.applyAsInt(card) == most).toList();
        String hit = (top.size() == 1 ? " has" : " have") + " hit " + count(most, word)
                + (top.size() == 1 ? "" : " each") + ", the most " + where + ".";
        return names(top) + hit + " The total for all batters is " + all.stream().mapToInt(hits).sum() + ".";
    }

    static String batter(Snapshot now, String player) {
        // A player bats in only one of the two innings.
        Innings innings = now.innings().stream()
                .filter(one -> one.batting().players().contains(player)).findFirst().orElse(null);
        BattingCard card = innings == null ? null : innings.battingCard(player);
        if (card == null) {
            return player + (innings != null && innings.finished() ? " did not bat." : " has not batted yet.");
        }
        String strikeRate = card.balls() == 0 ? ""
                : ", strike rate " + twoDecimals(card.runs() * 100.0 / card.balls());
        return player + " made " + count(card.runs(), "run") + " from " + count(card.balls(), "ball")
                + " in innings " + innings.number() + ", with " + count(card.fours(), "four") + " and "
                + count(card.sixes(), "six") + strikeRate + ". "
                + (card.howOut() == null ? "Not out." : "Out: " + card.howOut() + ".");
    }

    static String bowler(Snapshot now, String player) {
        Innings innings = now.innings().stream()
                .filter(one -> one.bowling().players().contains(player)).findFirst().orElse(null);
        BowlingCard card = innings == null ? null : bowlingCard(innings.score(), player);
        if (card == null) {
            return player + (innings != null && innings.finished() ? " did not bowl." : " has not bowled yet.");
        }
        String economy = card.legalBalls() == 0 ? ""
                : ", economy " + twoDecimals(Overs.runsPerOver(card.runs(), card.legalBalls()));
        return player + " has " + figures(card) + " in innings " + innings.number() + economy + ".";
    }

    static String atTheCrease(Snapshot now) {
        MatchState state = now.state();
        if (now.matchOver()) {
            return "Nobody is playing right now, because the match is over.";
        }
        if (now.betweenInnings()) {
            return "Innings 2 is about to begin. " + state.striker() + " and " + state.nonStriker()
                    + " will open the batting for " + state.battingSecond().name() + ", and " + state.bowler()
                    + " will bowl.";
        }
        Innings innings = now.currentInnings();
        BattingCard striker = innings.battingCard(state.striker());
        BattingCard other = innings.battingCard(state.nonStriker());
        BowlingCard bowler = bowlingCard(innings.score(), state.bowler());
        return striker.name() + " is facing (" + striker.runs() + " from " + count(striker.balls(), "ball")
                + ") and " + other.name() + " is at the other end (" + other.runs() + " from "
                + count(other.balls(), "ball") + "). " + state.bowler() + " is bowling"
                + (bowler == null ? ", for the first time in this match." : " (" + figures(bowler) + ").");
    }

    private static BowlingCard bowlingCard(InningsScore score, String player) {
        return score.bowling().stream().filter(card -> card.name().equals(player)).findFirst().orElse(null);
    }

    private static List<BattingCard> battingCards(List<Innings> covered) {
        return covered.stream().flatMap(innings -> innings.score().batting().stream()).toList();
    }

    private static int most(List<BattingCard> cards, ToIntFunction<BattingCard> value) {
        return cards.stream().mapToInt(value).max().orElse(0);
    }

    private static String names(List<BattingCard> cards) {
        return join(cards.stream().map(BattingCard::name).toList());
    }

    /** "2 wickets for 20 runs in 3.4 overs". */
    private static String figures(BowlingCard card) {
        return count(card.wickets(), "wicket") + " for " + count(card.runs(), "run") + " in "
                + Overs.text(card.legalBalls()) + " overs";
    }
}
