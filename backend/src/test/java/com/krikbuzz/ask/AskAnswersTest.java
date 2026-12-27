package com.krikbuzz.ask;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.match.InningsCard;
import com.krikbuzz.match.MatchDetails;
import com.krikbuzz.scoring.BattingCard;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Whole answers, compared word by word with what was worked out by hand (see AskTest for the balls). */
class AskAnswersTest extends AskTest {

    private static final String IN_CHASE = " As of 1.3 overs, innings 2.";

    /** form is null if the keyword router must understand the question without the LLM. */
    private record Case(String question, String form, String answer) {
    }

    private void check(List<Case> cases, String asOf) {
        long seq = matches.find(SANDBOX).lastSeq();
        List<String> wrong = new ArrayList<>();
        for (Case one : cases) {
            llm.reset();
            llm.alwaysAnswer(one.form() == null ? "the LLM must not be asked" : one.form());
            AskAnswer got = ask(one.question());
            if (!got.answer().equals(one.answer() + asOf)) {
                wrong.add(one.question() + "\n   expected: " + one.answer() + asOf + "\n   got:      " + got.answer());
            }
            assertThat(got.grounded()).as(one.question()).isTrue();
            assertThat(got.asOfSeq()).isEqualTo(seq);
            assertThat(llm.requests).as(one.question()).hasSize(one.form() == null ? 0 : 1);
        }
        assertThat(wrong).isEmpty();
    }

    @Test
    void duringTheChase() {
        playToTheChase();
        String score = "Cardboard Cobras are 23/1 after 1.3 overs, chasing 49. Paper Pandas made 48/10 in 4.5 overs.";
        String topScorer = "Lou Maple is the top scorer in this match with 15 runs from 5 balls.";
        String topBowler = "Val Willow has the most wickets in this match: 5 wickets for 0 runs in 0.5 overs.";
        String required = "Cardboard Cobras need 26 runs from 111 balls, which is 1.41 an over.";
        String overs = "Over 2 of innings 2 has 6 runs and 1 wicket from 3 balls, bowled by Hal Ivy. "
                + "Over 1 of innings 2 had 17 runs and 0 wickets, bowled by Gus Hazel.";
        String lastWicket = "The last wicket in this match was Lou Maple, out for 15: c Ian Juniper b Hal Ivy. "
                + "That made it 23/1 after 1.2 overs of innings 2.";
        String crease = "Ned Oakley is facing (0 from 1 ball) and Max Nettle is at the other end (8 from 3 balls). "
                + "Hal Ivy is bowling (1 wicket for 6 runs in 0.3 overs).";
        String extras1 = "Paper Pandas got 3 extras in innings 1 (wides 1, no-balls 1, byes 1, leg byes 0).";
        String extras2 = " Cardboard Cobras got 0 extras in innings 2 (wides 0, no-balls 0, byes 0, leg byes 0).";

        check(List.of(
                // Without the LLM
                new Case("What is the score?", null, score),
                new Case("score kya hai", null, score),
                new Case("kitne wicket gire", null, score),
                new Case("How many wickets have fallen?", null, score),
                new Case("What was the score in the first innings", null, "Paper Pandas made 48/10 in 4.5 overs."),
                new Case("Who is the top scorer?", null, topScorer),
                new Case("sabse zyada run kisne banaye", null, topScorer),
                new Case("Who scored the most runs in the 1st innings?", null,
                        "Asa Birch and Eli Fern are the top scorers in innings 1 with 12 runs each."),
                new Case("best bowler?", null, topBowler),
                new Case("sabse zyada wicket kisne liye", null, topBowler),
                new Case("Who took the most wickets in innings 2", null,
                        "Hal Ivy has the most wickets in innings 2: 1 wicket for 6 runs in 0.3 overs."),
                new Case("who hit the most sixes", null,
                        "Eli Fern has hit 2 sixes, the most in this match. The total for all batters is 6."),
                new Case("sabse zyada chauke kisne maare", null,
                        "Lou Maple has hit 2 fours, the most in this match. The total for all batters is 5."),
                new Case("What's the current run rate?", null, "Cardboard Cobras are scoring 15.33 runs an over in "
                        + "innings 2. Paper Pandas scored 9.93 runs an over in innings 1."),
                new Case("required run rate", null, required),
                new Case("kitne run chahiye", null, required),
                new Case("target kitna hai", null,
                        "The target is 49 for Cardboard Cobras, because Paper Pandas made 48."),
                new Case("How many runs in over 3?", null, "Over 3 of innings 1 had 13 runs and 1 wicket, bowled by "
                        + "Tom Ulmus. Over 3 of innings 2 has not been bowled."),
                new Case("runs in the 2nd over of innings 1", null,
                        "Over 2 of innings 1 had 11 runs and 1 wicket, bowled by Sam Teasel."),
                new Case("last over mein kitne run bane", null, overs),
                new Case("runs in the last over", null, overs),
                new Case("Which over had the most runs?", null, "This over has the most runs in this match: "
                        + "Over 1 of innings 2 had 17 runs and 0 wickets, bowled by Gus Hazel."),
                new Case("last 6 balls", null, "The last 6 balls, oldest first: 6 runs, no run, 2 runs, 6 runs, "
                        + "wicket, no run."),
                new Case("who took the last wicket", null, lastWicket),
                new Case("akhri wicket kiska tha", null, lastWicket),
                new Case("fall of wickets", null,
                        "Fall of wickets for Cardboard Cobras in innings 2: 23/1 Lou Maple (1.2 overs)."),
                new Case("fall of wickets in innings 1", null, "Fall of wickets for Paper Pandas in innings 1: "
                        + "11/1 Ben Cedar (0.5 overs), 19/2 Cy Dogwood (1.5 overs), 36/3 Dev Elm (2.5 overs), "
                        + "48/4 Eli Fern (3.5 overs), 48/5 Finn Gorse (4.0 overs), 48/6 Asa Birch (4.1 overs), "
                        + "48/7 Hal Ivy (4.2 overs), 48/8 Ian Juniper (4.3 overs), 48/9 Jon Kapok (4.4 overs), "
                        + "48/10 Kit Larch (4.5 overs)."),
                new Case("kitne extras", null, extras1 + extras2),
                new Case("current partnership", null,
                        "Ned Oakley and Max Nettle have put on 0 runs from 1 legal ball so far."),
                new Case("abhi kaun batting kar raha hai", null, crease),
                new Case("Who won?", null, "This match is still in progress. " + score
                        + " Before this one, the previous match ended: " + resultOfRunBefore() + "."),
                // With the LLM
                new Case("How is Eli Fern doing", form("BATTER_STATS", "Eli Fern", null, null, null),
                        "Eli Fern made 12 runs from 5 balls in innings 1, with 0 fours and 2 sixes, "
                                + "strike rate 240.00. Out: b Uri Vetch."),
                new Case("maple ne kitne run banaye", form("BATTER_STATS", "Lou Maple", null, null, null),
                        "Lou Maple made 15 runs from 5 balls in innings 2, with 2 fours and 1 six, "
                                + "strike rate 300.00. Out: c Ian Juniper b Hal Ivy."),
                new Case("Has Nettel hit anything?", form("BATTER_STATS", "Nettel", null, null, null),
                        "Max Nettle made 8 runs from 3 balls in innings 2, with 0 fours and 1 six, "
                                + "strike rate 266.67. Not out."),
                new Case("What about Oli Pine", form("BATTER_STATS", "Oli Pine", null, null, null),
                        "Oli Pine has not batted yet."),
                new Case("Sam Teasel ki economy", form("BOWLER_STATS", "Sam Teasel", null, null, null),
                        "Sam Teasel has 1 wicket for 11 runs in 1.0 overs in innings 1, economy 11.00."),
                new Case("Did Lou Maple bowl", form("BOWLER_STATS", "Lou Maple", null, null, null),
                        "Lou Maple did not bowl."),
                new Case("top scorer for the Pandas", form("TOP_SCORER", null, "Pandas", null, null),
                        "Asa Birch and Eli Fern are the top scorers in innings 1 with 12 runs each."),
                new Case("best bowler of paper pandas", form("TOP_WICKET_TAKER", null, "Paper Pandas", null, null),
                        "Hal Ivy has the most wickets in innings 2: 1 wicket for 6 runs in 0.3 overs."),
                new Case("What was the score after 3 overs", form("SCORE", null, null, 1, 3),
                        "Paper Pandas were 36/3 after over 3 of innings 1."),
                new Case("How many wides have there been", form("EXTRAS"), extras1 + extras2)
        ), IN_CHASE);
    }

    /** The same match and the same answers as above, but asked in Hindi and without the LLM. */
    @Test
    void duringTheChaseInHindi() {
        playToTheChase();
        String required = "Cardboard Cobras need 26 runs from 111 balls, which is 1.41 an over.";
        check(List.of(
                new Case("स्कोर क्या है?", null, "Cardboard Cobras are 23/1 after 1.3 overs, chasing 49. "
                        + "Paper Pandas made 48/10 in 4.5 overs."),
                new Case("पहली पारी का स्कोर क्या था", null, "Paper Pandas made 48/10 in 4.5 overs."),
                new Case("सबसे ज़्यादा रन किसने बनाए", null,
                        "Lou Maple is the top scorer in this match with 15 runs from 5 balls."),
                new Case("पहली पारी में सबसे ज्यादा रन किसने बनाए", null,
                        "Asa Birch and Eli Fern are the top scorers in innings 1 with 12 runs each."),
                new Case("सबसे ज़्यादा विकेट किसने लिए", null,
                        "Val Willow has the most wickets in this match: 5 wickets for 0 runs in 0.5 overs."),
                new Case("सबसे अच्छा गेंदबाज़ कौन है", null,
                        "Val Willow has the most wickets in this match: 5 wickets for 0 runs in 0.5 overs."),
                new Case("कितने विकेट गिरे", null, "Cardboard Cobras are 23/1 after 1.3 overs, chasing 49. "
                        + "Paper Pandas made 48/10 in 4.5 overs."),
                new Case("सबसे ज़्यादा छक्के किसने मारे", null,
                        "Eli Fern has hit 2 sixes, the most in this match. The total for all batters is 6."),
                new Case("सबसे ज़्यादा चौके किसने लगाए", null,
                        "Lou Maple has hit 2 fours, the most in this match. The total for all batters is 5."),
                new Case("रन रेट कितना है", null, "Cardboard Cobras are scoring 15.33 runs an over in "
                        + "innings 2. Paper Pandas scored 9.93 runs an over in innings 1."),
                new Case("जीतने के लिए कितने रन चाहिए", null, required),
                new Case("और कितने रन चाहिए", null, required),
                new Case("लक्ष्य क्या है", null,
                        "The target is 49 for Cardboard Cobras, because Paper Pandas made 48."),
                new Case("पहली पारी के तीसरे ओवर में कितने रन बने", null,
                        "Over 3 of innings 1 had 13 runs and 1 wicket, bowled by Tom Ulmus."),
                new Case("किस ओवर में सबसे ज़्यादा रन बने", null, "This over has the most runs in this match: "
                        + "Over 1 of innings 2 had 17 runs and 0 wickets, bowled by Gus Hazel."),
                new Case("पिछली छह गेंदों में क्या हुआ", null, "The last 6 balls, oldest first: 6 runs, no run, "
                        + "2 runs, 6 runs, wicket, no run."),
                new Case("आखिरी विकेट किसका गिरा", null, "The last wicket in this match was Lou Maple, out for 15: "
                        + "c Ian Juniper b Hal Ivy. That made it 23/1 after 1.2 overs of innings 2."),
                new Case("साझेदारी कितने रन की है", null,
                        "Ned Oakley and Max Nettle have put on 0 runs from 1 legal ball so far."),
                new Case("अभी बल्लेबाज़ी कौन कर रहा है", null, "Ned Oakley is facing (0 from 1 ball) and Max Nettle is "
                        + "at the other end (8 from 3 balls). Hal Ivy is bowling (1 wicket for 6 runs in 0.3 overs).")
        ), IN_CHASE);
    }

    /** startClean() in SandboxTest finished it, so it differs from test to test. */
    private String resultOfRunBefore() {
        int run = state().run() - 1;
        var last = matches.findLastBallOfRun(SANDBOX, run).score();
        int first = last.target() - 1;
        boolean pandasSecond = last.battingTeam().equals("Paper Pandas");
        String second = pandasSecond ? "Paper Pandas" : "Cardboard Cobras";
        String other = pandasSecond ? "Cardboard Cobras" : "Paper Pandas";
        if (last.runs() == first) {
            return "Match tied";
        }
        int margin = last.runs() > first ? 10 - last.wickets() : first - last.runs();
        String unit = last.runs() > first ? "wicket" : "run";
        return (last.runs() > first ? second : other) + " won by " + margin + " " + unit + (margin == 1 ? "" : "s");
    }

    @Test
    void duringInnings1() {
        playTo34Overs();
        check(List.of(
                new Case("who is the top scorer", null,
                        "Asa Birch and Eli Fern are the top scorers in this match with 12 runs each."),
                new Case("most wickets", null,
                        "Ray Sorrel and Sam Teasel have the most wickets in this match, 1 each."),
                new Case("most fours", null, "Asa Birch, Cy Dogwood and Dev Elm have hit 1 four each, the most in "
                        + "this match. The total for all batters is 3."),
                new Case("run rate", null, "Paper Pandas are scoring 13.09 runs an over in innings 1."),
                new Case("required rate", null, "There is no required rate yet, because the chase has not begun."),
                new Case("target?", null, "There is no target yet, because innings 1 is still being played."),
                new Case("partnership", null,
                        "Eli Fern and Asa Birch have put on 12 runs from 5 legal balls so far."),
                new Case("score in the second innings", null, "Innings 2 has not begun yet."),
                new Case("Cobras ka score", form("SCORE", null, "Cobras", null, null),
                        "Cardboard Cobras have not batted yet."),
                new Case("score after 4 overs", form("SCORE", null, null, null, 4),
                        "Over 4 of innings 1 has not been completed."),
                new Case("last 6 balls please", null, "The last 6 balls, oldest first: wicket and 1 run, no run, "
                        + "6 runs, 6 runs, no run, no run."),
                new Case("last wicket", null, "The last wicket in this match was Dev Elm, out for 8: "
                        + "run out (Pat Quince). That made it 36/3 after 2.5 overs of innings 1."),
                new Case("who is batting", null, "Eli Fern is facing (12 from 4 balls) and Asa Birch is at the other "
                        + "end (12 from 6 balls). Uri Vetch is bowling (0 wickets for 12 runs in 0.4 overs).")
        ), " As of 3.4 overs, innings 1.");
    }

    @Test
    void betweenTheInnings() {
        playToTheBreak();
        check(List.of(
                new Case("score", null, "Cardboard Cobras are 0/0 after 0.0 overs, chasing 49. "
                        + "Paper Pandas made 48/10 in 4.5 overs."),
                new Case("required run rate", null,
                        "Cardboard Cobras need 49 runs from 120 balls, which is 2.45 an over."),
                new Case("partnership", null,
                        "There is no partnership yet. Lou Maple and Max Nettle will open innings 2."),
                new Case("who is batting now", null, "Innings 2 is about to begin. Lou Maple and Max Nettle will open "
                        + "the batting for Cardboard Cobras, and Gus Hazel will bowl."),
                new Case("runs in the last over", null, "Over 5 of innings 1 has 0 runs and 5 wickets from 5 balls, "
                        + "bowled by Val Willow. Over 4 of innings 1 had 12 runs and 2 wickets, bowled by Uri Vetch."),
                new Case("fall of wickets", null, "No wicket has fallen in innings 2 yet."),
                new Case("top scorer in the second innings", null,
                        "Nobody has scored a run off the bat in innings 2 yet."),
                new Case("runs in over 1 of innings 2", null, "Over 1 of innings 2 has not been bowled.")
        ), " As of the break between the innings.");
    }

    @Test
    void afterTheEnd() {
        playToTheEnd();
        String score = "Cardboard Cobras made 51/1 in 2.2 overs. Paper Pandas made 48/10 in 4.5 overs.";
        String end = " As of the end of the match.";
        assertThat(ask("who won").answer()).startsWith("Cardboard Cobras won by 9 wickets. Before this one, ");
        check(List.of(
                new Case("score", null, "Cardboard Cobras won by 9 wickets. " + score),
                new Case("runs needed", null, "Nothing more is required, because the match is over. "
                        + "Cardboard Cobras won by 9 wickets."),
                new Case("target", null, "The target was 49 for Cardboard Cobras, because Paper Pandas made 48."),
                new Case("partnership", null, "Max Nettle and Ned Oakley put on 28 runs from 6 legal balls and were "
                        + "still together at the end."),
                new Case("who is bowling", null, "Nobody is playing right now, because the match is over.")
        ), end);
    }

    @Test
    void whenANewRunHasJustStarted() {
        playToTheEnd();
        // The teams swap, so the Cobras bat first now.
        bowl(runs(0));
        check(List.of(
                new Case("kaun jeeta", null, "This match is still in progress. Cardboard Cobras are 0/0 after 0.1 "
                        + "overs. Before this one, the previous match ended: Cardboard Cobras won by 9 wickets."),
                new Case("top scorer", null, "Nobody has scored a run off the bat in this match yet."),
                new Case("best bowler", null, "No bowler has taken a wicket in this match yet."),
                new Case("most sixes", null, "Nobody has hit a six in this match yet."),
                new Case("last wicket", null, "No wicket has fallen in this match yet."),
                new Case("last balls", null, "The last ball: no run."),
                new Case("runs in the last over", null,
                        "Over 1 of innings 1 has 0 runs and 0 wickets from 1 ball, bowled by Gus Hazel."),
                new Case("partnership", null, "Lou Maple and Max Nettle have put on 0 runs from 1 legal ball so far.")
        ), " As of 0.1 overs, innings 1.");
    }

    @Test
    void beforeTheFirstBall() {
        List<Case> cases = new ArrayList<>();
        for (String question : List.of("score", "top scorer", "best bowler", "run rate", "required rate", "target",
                "last wicket", "last 6 balls", "best over", "who is batting", "partnership", "extras", "who won")) {
            cases.add(new Case(question, null, "No ball has been bowled in this match yet."));
        }
        check(cases, "");
    }

    @Test
    void theNumbersAreThoseOfTheMatchEndpoint() {
        playToTheChase();
        MatchDetails details = http.get().uri("/api/matches/sandbox").exchange()
                .expectBody(MatchDetails.class).returnResult().getResponseBody();
        AskAnswer score = ask("score");
        assertThat(score.asOfSeq()).isEqualTo(details.match().lastSeq());
        for (InningsCard card : details.scorecard()) {
            assertThat(score.answer()).contains(card.battingTeam(), card.runs() + "/" + card.wickets(), card.overs());
            assertThat(ask("run rate").answer()).contains(String.valueOf(card.runRate()));
            assertThat(ask("extras").answer()).contains(card.battingTeam() + " got " + card.extras() + " extras");
            for (BattingCard batter : card.batting()) {
                String answer = askWithLlm("batting of " + batter.name(),
                        form("BATTER_STATS", batter.name(), null, null, null)).answer();
                assertThat(answer).startsWith(batter.name() + " made " + batter.runs() + " run")
                        .contains(" from " + batter.balls() + " ball", batter.fours() + " four",
                                batter.sixes() + " six", batter.howOut() == null ? "Not out" : batter.howOut());
            }
            for (var bowler : card.bowling()) {
                assertThat(askWithLlm("bowling of " + bowler.name(),
                        form("BOWLER_STATS", bowler.name(), null, null, null)).answer())
                        .startsWith(bowler.name() + " has " + bowler.wickets() + " wicket")
                        .contains(" for " + bowler.runs() + " run", " in " + bowler.overs() + " overs");
            }
        }
    }
}
