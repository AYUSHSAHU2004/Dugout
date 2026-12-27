package com.krikbuzz.ask;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.llm.FakeLlmClient;
import com.krikbuzz.llm.LlmSettings;
import com.krikbuzz.llm.TestLlm;
import com.krikbuzz.match.MatchRow;
import com.krikbuzz.scoring.ScoreEngine;
import com.krikbuzz.scoring.Team;
import com.krikbuzz.shared.RedisGuard;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

/** The two routers and the name search, without Spring, Redis or a database. */
class RouterTest {

    private final KeywordRouter keywords = new KeywordRouter();

    private Optional<Query> route(String question) {
        return keywords.route(Names.wordsOf(question));
    }

    @ParameterizedTest
    @CsvSource({
            "What's the score?, SCORE, , ",
            "kitne over hue, SCORE, , ",
            "pehli innings ka score, SCORE, 1, ",
            "TOP SCORER!!!, TOP_SCORER, , ",
            "last six balls, LAST_BALLS, , ",
            "runs in over 1 innings 2, OVER_RUNS, 2, 1",
            "5th over mein kitne run, OVER_RUNS, , 5",
            "Who won the match?, MATCH_RESULT, , ",
            "kitne chhakke lage, MOST_SIXES, , "
    })
    void theUsualQuestions(String question, Intent intent, Integer innings, Integer over) {
        assertThat(route(question)).contains(new Query(intent, null, null, innings, over));
    }

    @ParameterizedTest
    @CsvSource({
            "स्कोर क्या है, SCORE, , ",
            "स्कोर क्या चल रहा है?, SCORE, , ",
            "अभी तक कितने रन बने हैं, SCORE, , ",
            "कितने विकेट गिर गए, SCORE, , ",
            "कितने ओवर हो गए हैं, SCORE, , ",
            "पहली पारी का स्कोर बताओ, SCORE, 1, ",
            "सबसे ज़्यादा रन किसने बनाए?, TOP_SCORER, , ",
            "सबसे ज्यादा रन किसने बनाये।, TOP_SCORER, , ",
            "दूसरी पारी में सबसे ज़्यादा रन किसने बनाए, TOP_SCORER, 2, ",
            "सबसे ज़्यादा रन बनाने वाला बल्लेबाज़ कौन है, TOP_SCORER, , ",
            "टॉप स्कोरर कौन है, TOP_SCORER, , ",
            "सबसे ज़्यादा विकेट किसने लिए, TOP_WICKET_TAKER, , ",
            "सबसे अच्छा गेंदबाज़ कौन है, TOP_WICKET_TAKER, , ",
            "सबसे ज़्यादा छक्के किसने मारे, MOST_SIXES, , ",
            "कितने छक्के लगे, MOST_SIXES, , ",
            "सबसे ज़्यादा चौके किसने लगाए, MOST_FOURS, , ",
            "रन रेट क्या है, RUN_RATE, , ",
            "रनरेट कितना है, RUN_RATE, , ",
            "कितने रन चाहिए, REQUIRED_RATE, , ",
            "और कितने रन चाहिए, REQUIRED_RATE, , ",
            "कितने रन और चाहिए, REQUIRED_RATE, , ",
            "जीतने के लिए कितने रन चाहिए, REQUIRED_RATE, , ",
            "लक्ष्य क्या है, TARGET, , ",
            "टारगेट कितना है, TARGET, , ",
            "पिछले ओवर में कितने रन बने, OVER_RUNS, , ",
            "इस ओवर में कितने रन बने, OVER_RUNS, , ",
            "पहले ओवर में कितने रन बने, OVER_RUNS, , 1",
            "पाँचवें ओवर में कितने रन बने, OVER_RUNS, , 5",
            "5वें ओवर में कितने रन बने, OVER_RUNS, , 5",
            "बारहवें ओवर में कितने रन बने, OVER_RUNS, , 12",
            "ओवर ५ में कितने रन बने, OVER_RUNS, , 5",
            "ओवर दो में कितने रन बने, OVER_RUNS, , 2",
            "दूसरी पारी के तीसरे ओवर में कितने रन बने, OVER_RUNS, 2, 3",
            "किस ओवर में सबसे ज़्यादा रन बने, BEST_OVER, , ",
            "कौन से ओवर में सबसे ज़्यादा रन बने, BEST_OVER, , ",
            "पिछली छह गेंदों में क्या हुआ, LAST_BALLS, , ",
            "आख़िरी 6 गेंद, LAST_BALLS, , ",
            "आखिरी विकेट किसने लिया, LAST_WICKET, , ",
            "पिछला विकेट किसका गिरा, LAST_WICKET, , ",
            "कितने एक्स्ट्रा रन बने, EXTRAS, , ",
            "साझेदारी कितने रन की है, PARTNERSHIP, , ",
            "अभी बल्लेबाज़ी कौन कर रहा है, CURRENT_PLAYERS, , ",
            "गेंदबाज़ी कौन कर रहा है, CURRENT_PLAYERS, , ",
            "क्रीज़ पर कौन है, CURRENT_PLAYERS, , ",
            "मैच किसने जीता, MATCH_RESULT, , ",
            "jeetne ke liye aur kitne run chahiye, REQUIRED_RATE, , ",
            "kitne out ho gaye, SCORE, , "
    })
    void theSameQuestionsInHindi(String question, Intent intent, Integer innings, Integer over) {
        assertThat(route(question)).contains(new Query(intent, null, null, innings, over));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "कौन जीतेगा",
            "कौन जीत रहा है",
            "सबसे कम रन किसने बनाए",
            "कौन आउट नहीं हुआ",
            "ज़ायद ने कितने रन बनाए",
            "5 ओवर के बाद स्कोर क्या था",
            "पांच ओवर में कितने रन बने",
            "एक ओवर में सबसे ज़्यादा छक्के",
            "पिछले मैच का स्कोर",
            "पिछले मैच में आखिरी विकेट किसने लिया",
            "पिछले वाले मैच में आखिरी विकेट किसने लिया",
            "पिछली 3 गेंदें",
            "स्कोर और रन रेट",
            "स्कोर और कितने रन चाहिए",
            "टॉस किसने जीता",
            "क्या स्कोर 200 है",
            "सबसे महंगा गेंदबाज़ कौन है",
            "किसने ओवर में सबसे ज़्यादा रन बनाए",
            "तीसरी पारी का स्कोर",
            "मौसम कैसा है",
            "से"
    })
    void inHindiNothingIsGuessedEither(String question) {
        assertThat(route(question)).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "How many runs did Zayd score?",
            "Who is not out?",
            "Who scored the least runs?",
            "sabse kam run kisne banaye",
            "Did Zayd score more runs than Milan?",
            "Who will win?",
            "Who won the last match?",
            "last match ka score",
            "Who won the toss?",
            "score after 10 overs",
            "score in over 5",
            "runs between over 5 and 10",
            "most runs in over 5",
            "most sixes in an over",
            "best strike rate",
            "is the score 200?",
            "partnership in the first innings",
            "last 3 balls",
            "is the match",
            "score score score 500",
            "",
            "???"
    })
    void anythingElseIsNotGuessed(String question) {
        assertThat(route(question)).isEmpty();
    }

    @ParameterizedTest
    @CsvSource({
            "zayd, zayd, true",
            "zyad, zayd, true",
            "corin, corrin, true",
            "corrrin, corrin, true",
            "korrin, corrin, true",
            "ben, ken, false",
            "kohli, corrin, false",
            "za, zayd, false",
            "ydaz, zayd, false"
    })
    void onlySmallTyposAreAllowed(String typed, String name, boolean close) {
        assertThat(Names.isClose(typed, name)).isEqualTo(close);
        assertThat(Names.isClose(name, typed)).isEqualTo(close);
    }

    @Test
    void anExactNameWinsOverATypo() {
        List<String> names = List.of("Sara Khan", "Sana Khan", "Sara Lind");
        assertThat(Names.find(List.of("sana"), names)).containsExactly("Sana Khan");
        assertThat(Names.find(List.of("khan"), names)).containsExactly("Sara Khan", "Sana Khan");
        assertThat(Names.find(List.of("sara", "khan"), names)).containsExactly("Sara Khan");
        assertThat(Names.find(List.of("saraa", "lind"), names)).containsExactly("Sara Lind");
        assertThat(Names.find(List.of("kohli"), names)).isEmpty();
    }

    @Test
    void withoutAKeyOrBudgetTheLlmIsNotCalled() {
        String form = "{\"intent\":\"SCORE\"}";
        assertThat(callsWith(TestLlm.settings("test-key", 100, 1000), form)).isEqualTo(1);
        assertThat(callsWith(TestLlm.settings("", 100, 1000), form)).isZero();
        assertThat(callsWith(TestLlm.settings("test-key", 0, 1000), form)).isZero();
        assertThat(callsWith(TestLlm.settings("test-key", 100, 0), form)).isZero();
    }

    /** Asks once, and checks that there is a query exactly when the LLM was called. */
    private int callsWith(LlmSettings settings, String form) {
        FakeLlmClient client = new FakeLlmClient();
        client.alwaysAnswer(form);
        LlmRouter router = new LlmRouter(TestLlm.service(client, settings), TestLlm.deadRedis(), new RedisGuard(),
                JsonMapper.builder().build());
        Optional<Query> query = router.route(match(), "how are they doing");
        assertThat(query.isPresent()).isEqualTo(!client.requests.isEmpty());
        return client.requests.size();
    }

    private static MatchRow match() {
        return new MatchRow("m", "M", "Team A", "Team B", 0, ScoreEngine.start(1, team("A"), team("B")));
    }

    private static Team team(String p) {
        List<String> players = List.of(p + 1, p + 2, p + 3, p + 4, p + 5, p + 6, p + 7, p + 8, p + 9, p + 10, p + 11);
        return new Team("Team " + p, players, players.subList(6, 11));
    }
}
