package com.krikbuzz.ask;

import com.krikbuzz.llm.FakeLlmClient;
import com.krikbuzz.match.MatchRow;
import com.krikbuzz.prediction.SandboxTest;
import com.krikbuzz.scoring.Delivery;
import com.krikbuzz.scoring.ExtraType;
import com.krikbuzz.scoring.ScoreEngine;
import com.krikbuzz.scoring.Team;
import com.krikbuzz.scoring.Wicket;
import com.krikbuzz.scoring.WicketKind;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.client.RestTestClient;

/**
 * Plays one fixed match in sandbox. The Paper Pandas always bat first here. All expected numbers in the
 * tests were added up by hand from the balls below.
 */
abstract class AskTest extends SandboxTest {

    private static int lastIp;

    @Autowired
    FakeLlmClient llm;

    @Autowired
    StringRedisTemplate redis;

    @BeforeEach
    void newMatch() {
        llm.reset();
        Set<String> remembered = redis.keys("ask:*");
        redis.delete(remembered);
        startRunWithPandasBatting();
    }

    /** SandboxTest leaves a complete match. This starts the next run without a ball. */
    void startRunWithPandasBatting() {
        MatchRow match = matches.find(SANDBOX);
        Team first = match.state().battingFirst();
        Team second = match.state().battingSecond();
        boolean pandasFirst = first.name().equals("Paper Pandas");
        matches.updateMatch(SANDBOX, match.lastSeq(), ScoreEngine.start(match.state().run() + 1,
                pandasFirst ? first : second, pandasFirst ? second : first));
    }

    /**
     * Innings 1 up to 3.4 overs, 48/3. The bowlers are Ray Sorrel, Sam Teasel, Tom Ulmus and Uri Vetch.
     *
     * Over 1, 12 runs: Asa 4, Asa 1, Ben 0, Ben 6, Ben bowled (11/1), Cy 1.
     * Over 2, 11 runs: wide, Cy 4, Cy 2, Cy 0, Cy 0, Cy caught by Quin Rowan (19/2), Dev 4.
     * Over 3, 13 runs: Asa 6, no-ball and 1 by Asa, Dev 1, bye, Dev 2, Dev 1 and run out by Pat Quince (36/3), Asa 0.
     * Over 4 so far, 12 runs: Eli 6, Eli 6, Eli 0, Eli 0.
     *
     * Asa 12 (6 balls), Ben 6 (3), Cy 7 (6), Dev 8 (4), Eli 12 (4). Extras 3.
     */
    void playTo34Overs() {
        bowl(runs(4), runs(1), runs(0), runs(6), bowled("Ben Cedar"), runs(1));
        bowl(new Delivery(0, 1, ExtraType.WIDE, null), runs(4), runs(2), runs(0), runs(0),
                new Delivery(0, 0, null, new Wicket("Cy Dogwood", WicketKind.CAUGHT, "Quin Rowan")), runs(4));
        bowl(runs(6), new Delivery(1, 1, ExtraType.NOBALL, null), runs(1), new Delivery(0, 1, ExtraType.BYE, null),
                runs(2), new Delivery(1, 0, null, new Wicket("Dev Elm", WicketKind.RUN_OUT, "Pat Quince")), runs(0));
        bowl(runs(6), runs(6), runs(0), runs(0));
    }

    /** Seven wickets in seven balls: Eli and Finn to Uri Vetch, the other five to Val Willow. 48 all out in 4.5 overs. */
    void playToTheBreak() {
        playTo34Overs();
        for (int i = 0; i < 7; i++) {
            bowlWicket();
        }
    }

    /**
     * Innings 2 up to 1.3 overs, 23/1, chasing 49. The bowlers are Gus Hazel and Hal Ivy.
     *
     * Over 1, 17 runs: Lou 4, Lou 4, Lou 1, Max 6, Max 0, Max 2.
     * Over 2 so far, 6 runs: Lou 6, Lou caught by Ian Juniper (23/1), Ned 0.
     */
    void playToTheChase() {
        playToTheBreak();
        bowl(runs(4), runs(4), runs(1), runs(6), runs(0), runs(2));
        bowl(runs(6), new Delivery(0, 0, null, new Wicket("Lou Maple", WicketKind.CAUGHT, "Ian Juniper")), runs(0));
    }

    /** Ned hits three sixes, which ends over 2, then Max 6 and 4: 51/1 in 2.2 overs. The Cobras win by 9 wickets. */
    void playToTheEnd() {
        playToTheChase();
        bowl(runs(6), runs(6), runs(6), runs(6), runs(4));
    }

    static Delivery bowled(String batter) {
        return new Delivery(0, 0, null, new Wicket(batter, WicketKind.BOWLED, null));
    }

    /** Every call comes from another IP, so the limit of 10 questions does not get in the way. */
    static String newIp() {
        lastIp++;
        return "198.51." + lastIp / 250 + "." + (lastIp % 250 + 1);
    }

    RestTestClient.ResponseSpec send(String matchId, Object question, String ip) {
        return http.post().uri("/api/matches/" + matchId + "/ask").header("CF-Connecting-IP", ip)
                .contentType(MediaType.APPLICATION_JSON).body(Map.of("question", question)).exchange();
    }

    AskAnswer ask(String question) {
        return send(SANDBOX, question, newIp()).expectStatus().isOk()
                .expectBody(AskAnswer.class).returnResult().getResponseBody();
    }

    /** The LLM answers the next questions with this form. */
    AskAnswer askWithLlm(String question, String form) {
        llm.alwaysAnswer(form);
        return ask(question);
    }

    static String form(String intent) {
        return form(intent, null, null, null, null);
    }

    static String form(String intent, String player, String team, Integer innings, Integer over) {
        return "{\"intent\":\"%s\",\"player\":%s,\"team\":%s,\"innings\":%s,\"over\":%s}"
                .formatted(intent, quoted(player), quoted(team), innings, over);
    }

    private static String quoted(String text) {
        return text == null ? null : "\"" + text + "\"";
    }
}
