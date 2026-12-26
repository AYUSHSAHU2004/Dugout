package com.krikbuzz.commentary;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.match.Ball;
import com.krikbuzz.match.ScoreInfo;
import com.krikbuzz.match.WicketInfo;
import java.io.IOException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

class LiveLineCheckTest {

    private static final ScoreInfo SCORE = new ScoreInfo("Desert Comets", 98, 2, "12.4", 7.74, null);
    private static final Ball SIX = ball(6, null, "lofted drive", "long-on");
    private static final Ball CAUGHT = ball(0, new WicketInfo("Milan Ostrava", "caught", "Kabir Thistle"),
            "slog sweep", "midwicket");
    private static final Ball RUN_OUT = ball(0, new WicketInfo("Harlan Pike", "run_out", "Neel Barucha"),
            "push", "covers");

    private final LiveLineCheck check;

    LiveLineCheckTest() throws IOException {
        check = new LiveLineCheck(new CommentaryBank(new JsonMapper()));
    }

    private static Ball ball(int runs, WicketInfo wicket, String shot, String zone) {
        return new Ball("ball", "demo", 1234, 7, 1, 13, 4, true, "Milan Ostrava", "Harlan Pike", "Omkar Vyasan",
                runs, 0, null, runs, wicket, shot, zone, SCORE, null, null);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "Milan Ostrava launches Omkar Vyasan over long-on for a towering six!",
            "Wow, that was huge! Milan Ostrava launches a lofted drive over long-on for six.",
            "Ostrava lofts it high over long-on. That is six all the way!",
            "Vyasan can only watch as Milan Ostrava's lofted drive sails away for a maximum."})
    void goodLinesForASix(String line) {
        assertThat(check.problem(line, SIX)).isNull();
    }

    @Test
    void goodLinesForWickets() {
        assertThat(check.problem("Ostrava goes for the slog sweep, and Kabir Thistle takes the catch at midwicket!",
                CAUGHT)).isNull();
        assertThat(check.problem("Neel Barucha is quick at cover, and Harlan Pike is run out!", RUN_OUT)).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "Milan Ostrava hits a six and moves to 57!", // invented
            "Milan Ostrava hits a six of 104 metres!",
            "Six more, and that is 98 on the board for Ostrava!", // in the ball, but it is the team's
            "Milan Ostrava hits the third six of the night!",
            "Milan Ostrava hits another six over long-on!",
            "Milan Ostrava brings up a fifty with a six!"})
    void numbersAndStatisticsAreRefused(String line) {
        assertThat(check.problem(line, SIX)).isNotNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "What a six by Kohli over long-on!", // in no match of ours
            "Kohli launches it over long-on for six!", // the same at the start, where every word has a capital
            "What a hit. Kohli gets six over long-on!",
            "A huge six over long-on by Harlan Pike!", // only the batter at the other end
            "A huge six by Milan Ostrava off Jai Pellam!", // plays, but did not bowl this ball
            "A huge six for Mumbai!"})
    void namesThatDoNotBelongToTheBallAreRefused(String line) {
        assertThat(check.problem(line, SIX)).isNotNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "Milan Ostrava finds the boundary for four!",
            "Milan Ostrava is caught at long-on!",
            "Milan Ostrava hits a six over midwicket!", // wrong place
            "Milan Ostrava pulls it for six!", // wrong shot
            "A lovely shot by Milan Ostrava."}) // does not say what happened
    void wrongOutcomesAreRefused(String line) {
        assertThat(check.problem(line, SIX)).isNotNull();
    }

    @Test
    void aWicketMustBeTheRightOne() {
        assertThat(check.problem("Milan Ostrava is bowled by Omkar Vyasan!", CAUGHT)).isNotNull();
        assertThat(check.problem("Milan Ostrava slog sweeps for six!", CAUGHT)).isNotNull();
        // Pike is out, not the batter who hit the ball.
        assertThat(check.problem("Neel Barucha is quick at cover, and Milan Ostrava is run out!", RUN_OUT)).isNotNull();
    }

    /** Words that look like another outcome but are not one. The real outcome words stay refused. */
    @Test
    void harmlessPhrasesAreAllowed() {
        Situation four = new Situation("runs", 4, "cut");
        assertThat(LineRules.problem(four, "{batter} does not miss out. Four!")).isNull();
        assertThat(LineRules.problem(four, "{batter} is out. Four!")).isEqualTo("wicket");
        assertThat(LineRules.problem(four, "{bowler} just stands and watches. Four!")).isNull();
        assertThat(LineRules.problem(four, "{batter} hits it into the stands. Four!")).isEqualTo("six");
        Situation miss = new Situation("runs", 0, "play and miss");
        assertThat(LineRules.problem(miss, "Well bowled, {bowler}!")).isNull();
        assertThat(LineRules.problem(miss, "{batter} is bowled!")).isEqualTo("bowled");
        assertThat(LineRules.problem(miss, "{batter} leaves it.")).isEqualTo("other shot");
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "{batter} hits a six!", "<b>Six!</b>", "SIX!!! 🚀", "Six over long-on!\nWow."})
    void garbageIsRefused(String line) {
        assertThat(check.problem(line, SIX)).isNotNull();
    }

    @Test
    void aSixOffANoBallMustSayBoth() {
        Ball ball = new Ball("ball", "demo", 1234, 7, 1, 13, 4, false, "Milan Ostrava", "Harlan Pike", "Omkar Vyasan",
                6, 1, "noball", 7, null, "lofted drive", "long-on", SCORE, null, null);
        assertThat(check.problem("Milan Ostrava hits a six off a no-ball!", ball)).isNull();
        assertThat(check.problem("Milan Ostrava hits a huge six!", ball)).isEqualTo("outcome is missing");
    }

    @Test
    void tooLongIsRefused() {
        assertThat(check.problem("Milan Ostrava hits a six" + " and a very long way it goes".repeat(5) + "!", SIX))
                .isEqualTo("length");
    }
}
