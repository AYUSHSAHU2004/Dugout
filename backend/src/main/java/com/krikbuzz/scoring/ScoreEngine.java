package com.krikbuzz.scoring;

import java.util.ArrayList;
import java.util.List;

/**
 * The rules of a T20 match. Every method depends only on its arguments,
 * so the same balls always give the same match.
 */
public final class ScoreEngine {

    public static final int BALLS_PER_INNINGS = 120;
    public static final int MAX_WICKETS = 10;

    private ScoreEngine() {
    }

    public static MatchState start(int run, Team battingFirst, Team battingSecond) {
        List<String> batters = battingFirst.players();
        return new MatchState(run, 1, battingFirst, battingSecond,
                openingScore(battingFirst), new InningsScore(0, 0, 0, 0, List.of(), List.of()), null,
                batters.get(0), batters.get(1), bowlerForOver(battingSecond, 0),
                List.of(), 2, Phase.LIVE, null);
    }

    public static MatchState apply(MatchState state, Delivery d) {
        if (state.phase() == Phase.COMPLETE) {
            throw new IllegalStateException("The match is complete");
        }
        checkPlayerOut(state, d.wicket());

        // 1. Add the ball to the scorecard.
        InningsScore old = state.currentScore();
        int runs = old.runs() + d.runs();
        boolean targetReached = state.target() != null && runs >= state.target();
        // The winning run ends the match, so a wicket later on the same ball does not count.
        Wicket wicket = targetReached ? null : d.wicket();
        InningsScore score = new InningsScore(
                runs,
                old.wickets() + (wicket != null ? 1 : 0),
                old.legalBalls() + (d.legal() ? 1 : 0),
                old.extras() + d.extras(),
                updateBatting(state, d, wicket),
                updateBowling(state, d, wicket));

        // 2. The batters change ends if they ran an odd number.
        String striker = state.striker();
        String nonStriker = state.nonStriker();
        if (d.runsRun() % 2 == 1) {
            striker = state.nonStriker();
            nonStriker = state.striker();
        }
        List<Delivery> thisOver = new ArrayList<>(state.thisOver());
        thisOver.add(d);

        // 3. Is the innings over?
        boolean inningsOver = targetReached
                || score.wickets() == MAX_WICKETS
                || score.legalBalls() == BALLS_PER_INNINGS;
        if (inningsOver && state.innings() == 1) {
            return startSecondInnings(state, score);
        }
        if (inningsOver) {
            return new MatchState(state.run(), 2, state.battingFirst(), state.battingSecond(),
                    state.firstInnings(), score, state.target(),
                    striker, nonStriker, state.bowler(),
                    thisOver, state.nextBatter(), Phase.COMPLETE,
                    resultText(state.battingFirst().name(), state.battingSecond().name(),
                            state.firstInnings().runs(), score.runs(), score.wickets()));
        }

        // 4. After a wicket, the next batter takes the place of the one who is out.
        int nextBatter = state.nextBatter();
        if (wicket != null) {
            String newBatter = state.battingTeam().players().get(nextBatter);
            nextBatter++;
            score = addBatter(score, newBatter);
            if (striker.equals(wicket.playerOut())) {
                striker = newBatter;
            } else {
                nonStriker = newBatter;
            }
        }

        // 5. After 6 legal balls, the other batter faces and a new bowler comes on.
        String bowler = state.bowler();
        if (d.legal() && score.legalBalls() % 6 == 0) {
            String previousStriker = striker;
            striker = nonStriker;
            nonStriker = previousStriker;
            bowler = bowlerForOver(state.bowlingTeam(), score.legalBalls() / 6);
            thisOver = List.of();
        }

        boolean first = state.innings() == 1;
        return new MatchState(state.run(), state.innings(), state.battingFirst(), state.battingSecond(),
                first ? score : state.firstInnings(), first ? state.secondInnings() : score, state.target(),
                striker, nonStriker, bowler,
                thisOver, nextBatter, Phase.LIVE, null);
    }

    private static MatchState startSecondInnings(MatchState state, InningsScore firstInnings) {
        Team batting = state.battingSecond();
        return new MatchState(state.run(), 2, state.battingFirst(), batting,
                firstInnings, openingScore(batting), firstInnings.runs() + 1,
                batting.players().get(0), batting.players().get(1), bowlerForOver(state.battingFirst(), 0),
                List.of(), 2, Phase.LIVE, null);
    }

    /**
     * The bowlers take turns in a fixed order. With 5 or more of them, nobody bowls
     * two overs in a row and nobody bowls more than 4 of the 20.
     */
    private static String bowlerForOver(Team team, int oversDone) {
        return team.bowlers().get(oversDone % team.bowlers().size());
    }

    private static InningsScore openingScore(Team team) {
        InningsScore empty = new InningsScore(0, 0, 0, 0, List.of(), List.of());
        return addBatter(addBatter(empty, team.players().get(0)), team.players().get(1));
    }

    private static InningsScore addBatter(InningsScore score, String name) {
        List<BattingCard> batting = new ArrayList<>(score.batting());
        batting.add(new BattingCard(name, 0, 0, 0, 0, null));
        return new InningsScore(score.runs(), score.wickets(), score.legalBalls(), score.extras(),
                batting, score.bowling());
    }

    private static List<BattingCard> updateBatting(MatchState state, Delivery d, Wicket wicket) {
        List<BattingCard> cards = new ArrayList<>();
        for (BattingCard card : state.currentScore().batting()) {
            BattingCard updated = card;
            if (card.name().equals(state.striker())) {
                updated = new BattingCard(card.name(),
                        card.runs() + d.runsBat(),
                        card.balls() + (d.extraType() == ExtraType.WIDE ? 0 : 1),
                        card.fours() + (d.runsBat() == 4 ? 1 : 0),
                        card.sixes() + (d.runsBat() == 6 ? 1 : 0),
                        null);
            }
            if (wicket != null && card.name().equals(wicket.playerOut())) {
                updated = new BattingCard(updated.name(), updated.runs(), updated.balls(),
                        updated.fours(), updated.sixes(), howOut(wicket, state.bowler()));
            }
            cards.add(updated);
        }
        return cards;
    }

    private static List<BowlingCard> updateBowling(MatchState state, Delivery d, Wicket wicket) {
        List<BowlingCard> cards = new ArrayList<>(state.currentScore().bowling());
        int position = 0;
        while (position < cards.size() && !cards.get(position).name().equals(state.bowler())) {
            position++;
        }
        if (position == cards.size()) {
            // First ball by this bowler.
            cards.add(new BowlingCard(state.bowler(), 0, 0, 0));
        }
        BowlingCard card = cards.get(position);
        boolean bowlersWicket = wicket != null && wicket.kind() != WicketKind.RUN_OUT;
        cards.set(position, new BowlingCard(card.name(),
                card.legalBalls() + (d.legal() ? 1 : 0),
                card.runs() + d.runsChargedToBowler(),
                card.wickets() + (bowlersWicket ? 1 : 0)));
        return cards;
    }

    private static void checkPlayerOut(MatchState state, Wicket wicket) {
        if (wicket == null || wicket.playerOut().equals(state.striker())) {
            return;
        }
        boolean nonStrikerRunOut = wicket.kind() == WicketKind.RUN_OUT
                && wicket.playerOut().equals(state.nonStriker());
        if (!nonStrikerRunOut) {
            throw new IllegalArgumentException(wicket.playerOut() + " cannot be out " + wicket.kind() + " on this ball");
        }
    }

    private static String howOut(Wicket wicket, String bowler) {
        return switch (wicket.kind()) {
            case BOWLED -> "b " + bowler;
            case CAUGHT -> "c " + wicket.fielder() + " b " + bowler;
            case LBW -> "lbw b " + bowler;
            case STUMPED -> "st " + wicket.fielder() + " b " + bowler;
            case HIT_WICKET -> "hit wicket b " + bowler;
            case RUN_OUT -> "run out (" + wicket.fielder() + ")";
        };
    }

    /** Also used for the run before the current one, of which only the balls are stored. */
    public static String resultText(String battingFirst, String battingSecond, int firstRuns,
                                    int secondRuns, int secondWickets) {
        if (secondRuns > firstRuns) {
            return battingSecond + " won by " + count(MAX_WICKETS - secondWickets, "wicket");
        }
        if (secondRuns < firstRuns) {
            return battingFirst + " won by " + count(firstRuns - secondRuns, "run");
        }
        return "Match tied";
    }

    private static String count(int number, String word) {
        return number + " " + word + (number == 1 ? "" : "s");
    }
}
