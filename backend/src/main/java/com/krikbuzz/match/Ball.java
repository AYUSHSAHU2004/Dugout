package com.krikbuzz.match;

import com.krikbuzz.scoring.Delivery;
import com.krikbuzz.scoring.ExtraType;
import com.krikbuzz.scoring.InningsScore;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Wicket;
import com.krikbuzz.scoring.WicketKind;
import java.time.Instant;
import java.util.Locale;

/** The ball JSON from the contract. The field names must not change. */
public record Ball(String type, String matchId, long seq, int run, int innings, int over, int ballInOver,
                   boolean legal, String batter, String nonStriker, String bowler,
                   int runsBat, int extras, String extraType, int runs, WicketInfo wicket,
                   String shot, String zone, ScoreInfo score, String commentary, Instant ts) {

    /**
     * Who batted and bowled comes from the state before the ball, because the state after it
     * already describes the next ball. The score comes from the state after it.
     * commentary and ts are null here. MatchService adds them, and they have their own database columns.
     */
    static Ball of(String matchId, long seq, MatchState before, GeneratedBall generated, MatchState after) {
        Delivery d = generated.delivery();
        // After the last ball of innings 1, "after" is already in innings 2. Use the innings of this ball.
        InningsScore score = before.innings() == 1 ? after.firstInnings() : after.secondInnings();
        return new Ball("ball", matchId, seq, before.run(), before.innings(),
                before.currentOver(), before.thisOver().size() + 1,
                d.legal(), before.striker(), before.nonStriker(), before.bowler(),
                d.runsBat(), d.extras(), d.extraType() == null ? null : lower(d.extraType()), d.runs(),
                wicketInfo(d.wicket()), generated.shot(), generated.zone(),
                ScoreInfo.of(before.battingTeam().name(), score, before.target()),
                null, null);
    }

    public Ball withCommentary(String newCommentary) {
        return withCommentaryAndTime(newCommentary, ts);
    }

    Ball withCommentaryAndTime(String newCommentary, Instant newTs) {
        return new Ball(type, matchId, seq, run, innings, over, ballInOver, legal, batter, nonStriker, bowler,
                runsBat, extras, extraType, runs, wicket, shot, zone, score, newCommentary, newTs);
    }

    /** The way back: what the score engine needs to score this ball again. */
    Delivery delivery() {
        ExtraType extra = extraType == null ? null : ExtraType.valueOf(extraType.toUpperCase(Locale.ROOT));
        Wicket out = wicket == null ? null : new Wicket(wicket.playerOut(),
                WicketKind.valueOf(wicket.kind().toUpperCase(Locale.ROOT)), wicket.fielder());
        return new Delivery(runsBat, extras, extra, out);
    }

    private static WicketInfo wicketInfo(Wicket wicket) {
        if (wicket == null) {
            return null;
        }
        return new WicketInfo(wicket.playerOut(), lower(wicket.kind()), wicket.fielder());
    }

    private static String lower(Enum<?> value) {
        return value.name().toLowerCase(Locale.ROOT);
    }
}
