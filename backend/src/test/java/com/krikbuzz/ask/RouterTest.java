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
