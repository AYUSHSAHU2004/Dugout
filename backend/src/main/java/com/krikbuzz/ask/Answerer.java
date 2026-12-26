package com.krikbuzz.ask;

import com.krikbuzz.ask.Snapshot.Innings;
import com.krikbuzz.match.OverRef;
import com.krikbuzz.scoring.BattingCard;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Team;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;

/**
 * Writes the answer to a query. Every number and every name in it comes from the snapshot, and the only
 * thing it takes from the question is which innings, over, team or player it is about.
 */
final class Answerer {

    static final String EXAMPLES = " Try \"Who is the top scorer?\" or \"What is the run rate?\"";
    static final String UNSUPPORTED = "I can only answer from this match's ball-by-ball data, and that isn't in it.";
    static final String NOT_UNDERSTOOD = "I couldn't understand that right now.";

    // These can be asked for one innings or one team. The others are about the whole match or this moment.
    private static final Set<Intent> BY_INNINGS = EnumSet.of(Intent.SCORE, Intent.TOP_SCORER,
            Intent.TOP_WICKET_TAKER, Intent.MOST_SIXES, Intent.MOST_FOURS, Intent.RUN_RATE, Intent.OVER_RUNS,
            Intent.BEST_OVER, Intent.LAST_WICKET, Intent.FALL_OF_WICKETS, Intent.EXTRAS);

    private Answerer() {
    }

    static AskAnswer notUnderstood(Snapshot now) {
        return new AskAnswer(NOT_UNDERSTOOD + EXAMPLES, false, null, now.match().lastSeq());
    }

    static AskAnswer answer(Snapshot now, Query query) {
        if (query.intent() == Intent.UNSUPPORTED) {
            return refusal(now, query, UNSUPPORTED + EXAMPLES);
        }
        if (query.innings() != null && query.innings() != 1 && query.innings() != 2) {
            return refusal(now, query, "This match has only innings 1 and 2.");
        }
        if (query.over() != null && (query.over() < 1 || query.over() > OverRef.LAST_OVER)) {
            return refusal(now, query, "An innings has only overs 1 to " + OverRef.LAST_OVER + ".");
        }
        Team first = now.state().battingFirst();
        Team second = now.state().battingSecond();

        Team team = null;
        if (query.team() != null) {
            List<String> teams = Names.find(query.team(), List.of(first.name(), second.name()));
            if (teams.size() != 1) {
                return refusal(now, query, "There is no team with that name in this match. The teams are "
                        + first.name() + " and " + second.name() + ".");
            }
            team = teams.getFirst().equals(first.name()) ? first : second;
        }

        String player = null;
        if (Query.ABOUT_A_PLAYER.contains(query.intent())) {
            if (query.player() == null) {
                return refusal(now, query, "Which player do you mean? Please ask again with the name.");
            }
            List<String> all = Stream.concat(first.players().stream(), second.players().stream()).toList();
            List<String> players = Names.find(query.player(), all);
            if (players.isEmpty()) {
                return refusal(now, query, "There is no player with that name in this match.");
            }
            if (players.size() > 1) {
                return refusal(now, query, "Which player do you mean: " + String.join(" or ", players) + "?");
            }
            player = players.getFirst();
        }

        String text = now.balls().isEmpty()
                ? "No ball has been bowled in this match yet."
                : fact(now, query, team, player) + " " + now.asOf();
        return new AskAnswer(text, true, query.intent(), now.match().lastSeq());
    }

    private static AskAnswer refusal(Snapshot now, Query query, String text) {
        return new AskAnswer(text, false, query.intent(), now.match().lastSeq());
    }

    private static String fact(Snapshot now, Query query, Team team, String player) {
        List<Innings> covered = now.innings();
        String where = "in this match";
        if (BY_INNINGS.contains(query.intent())) {
            boolean bowling = query.intent() == Intent.TOP_WICKET_TAKER;
            covered = now.innings().stream()
                    .filter(one -> query.innings() == null || one.number() == query.innings())
                    .filter(one -> team == null || team.equals(bowling ? one.bowling() : one.batting()))
                    .toList();
            if (covered.isEmpty()) {
                return nothingThere(now.state(), query, team, bowling);
            }
            if (team != null || query.innings() != null) {
                where = "in innings " + covered.getFirst().number();
            }
        }
        return switch (query.intent()) {
            case SCORE -> query.over() == null
                    ? ScoreAnswers.score(now, covered)
                    : ScoreAnswers.scoreAfterOver(now, covered, query.over());
            case TOP_SCORER -> PlayerAnswers.topScorer(covered, where);
            case TOP_WICKET_TAKER -> PlayerAnswers.topWicketTaker(covered, where);
            case BATTER_STATS -> PlayerAnswers.batter(now, player);
            case BOWLER_STATS -> PlayerAnswers.bowler(now, player);
            case MOST_SIXES -> PlayerAnswers.mostBoundaries(covered, where, "six", BattingCard::sixes);
            case MOST_FOURS -> PlayerAnswers.mostBoundaries(covered, where, "four", BattingCard::fours);
            case RUN_RATE -> ScoreAnswers.runRate(covered);
            case REQUIRED_RATE -> ScoreAnswers.requiredRate(now);
            case TARGET -> ScoreAnswers.target(now);
            case OVER_RUNS -> query.over() == null
                    ? BallAnswers.latestOvers(now, covered)
                    : BallAnswers.over(now, covered, query.over());
            case BEST_OVER -> BallAnswers.bestOver(now, covered, where);
            case LAST_BALLS -> BallAnswers.lastBalls(now);
            case LAST_WICKET -> BallAnswers.lastWicket(now, covered, where);
            case FALL_OF_WICKETS -> BallAnswers.fallOfWickets(now, covered.getLast());
            case EXTRAS -> ScoreAnswers.extras(now, covered);
            case PARTNERSHIP -> BallAnswers.partnership(now);
            case CURRENT_PLAYERS -> PlayerAnswers.atTheCrease(now);
            case MATCH_RESULT -> ScoreAnswers.result(now);
            case UNSUPPORTED -> UNSUPPORTED; // Handled before.
        };
    }

    /** The innings the question names has not begun, or the team did not bat (or bowl) in it. */
    private static String nothingThere(MatchState state, Query query, Team team, boolean bowling) {
        if (query.innings() != null && query.innings() > state.innings()) {
            return "Innings 2 has not begun yet.";
        }
        String did = bowling ? "bowled" : "batted";
        if (query.innings() != null) {
            return team.name() + " have not " + did + " in innings " + query.innings() + ".";
        }
        return team.name() + " have not " + did + " yet.";
    }
}
