package com.krikbuzz.match;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.IntegrationTest;
import com.krikbuzz.commentary.CommentaryBank;
import com.krikbuzz.prediction.OverScorer;
import com.krikbuzz.scoring.Delivery;
import com.krikbuzz.scoring.ExtraType;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Phase;
import com.krikbuzz.scoring.ScoreEngine;
import com.krikbuzz.scoring.Team;
import com.krikbuzz.scoring.Wicket;
import com.krikbuzz.scoring.WicketKind;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.client.RestTestClient;
import org.springframework.transaction.support.TransactionTemplate;

/** GET /scorecard?atSeq= on a match of its own, whose balls are chosen by the test. */
class ScorecardAtTest extends IntegrationTest {

    private static final String MATCH = "scorecard-test";
    private static final Delivery DOT = new Delivery(0, 0, null, null);
    private static final Delivery ONE = new Delivery(1, 0, null, null);
    private static final Delivery SIX = new Delivery(6, 0, null, null);

    @Autowired
    MatchStore store;

    @Autowired
    OverScorer overScorer;

    @Autowired
    CommentaryBank commentary;

    @Autowired
    TransactionTemplate transaction;

    @Autowired
    JdbcTemplate jdbc;

    private final Random random = new Random();

    @BeforeEach
    void createMatch() {
        Team a = team("Team A", "A");
        Team b = team("Team B", "B");
        store.createIfMissing(MATCH, "Test", a.name(), b.name(), ScoreEngine.start(1, a, b));
    }

    @AfterEach
    void deleteMatch() {
        jdbc.update("DELETE FROM balls WHERE match_id = ?", MATCH);
        jdbc.update("DELETE FROM matches WHERE id = ?", MATCH);
    }

    @Test
    void everyBallOfAFullMatchGivesTheScorecardOfThatMoment() {
        MatchService service = service(new DeliveryGenerator(new Random(7)));
        List<Ball> balls = new ArrayList<>();
        List<MatchDetails> live = new ArrayList<>(); // What GET /api/matches/{id} answered after each ball.
        do {
            balls.add(service.advanceBall(MATCH));
            live.add(liveScorecard());
        } while (store.find(MATCH).state().phase() != Phase.COMPLETE);

        int overEnds = 0;
        for (int i = 0; i < balls.size(); i++) {
            Ball ball = balls.get(i);
            MatchDetails then = at(ball.seq());
            assertThat(then).isEqualTo(live.get(i));

            boolean endsOver = i == balls.size() - 1 || balls.get(i + 1).over() != ball.over()
                    || balls.get(i + 1).innings() != ball.innings();
            if (endsOver) {
                overEnds++;
                InningsCard card = then.scorecard().get(ball.innings() - 1);
                assertThat(card.battingTeam()).isEqualTo(ball.score().battingTeam());
                assertThat(card.runs()).isEqualTo(ball.score().runs());
                assertThat(card.wickets()).isEqualTo(ball.score().wickets());
                assertThat(card.overs()).isEqualTo(ball.score().overs());
                assertThat(card.runRate()).isEqualTo(ball.score().runRate());
            }
        }
        assertThat(overEnds).isGreaterThan(20);
        assertThat(live.getLast().result()).isNotNull();
        assertThat(balls).anyMatch(ball -> ball.wicket() != null).anyMatch(ball -> ball.extraType() != null);
    }

    @Test
    void afterTheFirstBallOnlyThatBallCounts() {
        bowl(SIX, 1);
        bowl(ONE, 5);

        MatchDetails first = at(1);
        assertThat(first.match().lastSeq()).isEqualTo(1);
        InningsCard card = first.scorecard().getFirst();
        assertThat(card.runs()).isEqualTo(6);
        assertThat(card.overs()).isEqualTo("0.1");
        assertThat(card.batting().getFirst().sixes()).isEqualTo(1);
    }

    @Test
    void aWideAddsRunsButNoBall() {
        bowl(ONE, 1);
        bowl(new Delivery(0, 3, ExtraType.WIDE, null), 1);
        bowl(ONE, 1);

        InningsCard card = at(2).scorecard().getFirst();
        assertThat(card.runs()).isEqualTo(4);
        assertThat(card.extras()).isEqualTo(3);
        assertThat(card.overs()).isEqualTo("0.1");
    }

    @Test
    void aWicketIsThereAfterItsBallAndNotBefore() {
        bowl(DOT, 1);
        bowl(new Delivery(0, 0, null, new Wicket("A1", WicketKind.CAUGHT, "B3")), 1);
        bowl(ONE, 1);

        assertThat(at(1).scorecard().getFirst().batting().getFirst().howOut()).isNull();
        InningsCard card = at(2).scorecard().getFirst();
        assertThat(card.wickets()).isEqualTo(1);
        assertThat(card.batting().getFirst().howOut()).isEqualTo("c B3 b B7");
        assertThat(card.batting()).hasSize(3);
    }

    @Test
    void theInningsChangesWithTheLastBallOfTheFirst() {
        bowl(ONE, 120);
        bowl(SIX, 1);

        assertThat(at(119).scorecard()).hasSize(1);
        assertThat(at(120).scorecard()).hasSize(2);
        assertThat(at(120).scorecard().getLast().overs()).isEqualTo("0.0");
        assertThat(at(121).scorecard().getFirst().runs()).isEqualTo(120);
        assertThat(at(121).scorecard().getLast().runs()).isEqualTo(6);
    }

    @Test
    void aWicketOnTheWinningBallDoesNotCountHereEither() {
        bowl(DOT, 120);
        String nonStriker = store.find(MATCH).state().nonStriker();
        bowl(new Delivery(1, 0, null, new Wicket(nonStriker, WicketKind.RUN_OUT, "A3")), 1);

        assertThat(at(121)).isEqualTo(liveScorecard());
        assertThat(at(121).scorecard().getLast().wickets()).isZero();
        assertThat(at(121).result()).isEqualTo("Team B won by 10 wickets");
    }

    @Test
    void afterANewRunTheOldBallsAreOutsideAndTheTeamsAreSwapped() {
        bowl(ONE, 120);
        bowl(SIX, 21); // 126 of 121 needed.
        ask(141, newIp()).expectStatus().isOk();
        bowl(ONE, 2);

        expectOutside(141);
        assertThat(at(142).scorecard().getFirst().battingTeam()).isEqualTo("Team B");
        assertThat(at(143)).isEqualTo(liveScorecard());
    }

    @ParameterizedTest
    @ValueSource(longs = {-1, 0, 4, Long.MAX_VALUE})
    void aSeqOutsideTheRunIs400(long atSeq) {
        bowl(ONE, 3);
        expectOutside(atSeq);
    }

    @Test
    void beforeTheFirstBallEverySeqIsOutside() {
        expectOutside(0);
        expectOutside(1);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "?atSeq=", "?atSeq=abc", "?atSeq=1.5"})
    void withoutAWholeNumberItIs400(String query) {
        http.get().uri("/api/matches/" + MATCH + "/scorecard" + query).header("X-Real-IP", newIp()).exchange()
                .expectStatus().isBadRequest()
                .expectBody().jsonPath("$.error").isEqualTo("INVALID_INPUT");
    }

    @Test
    void anUnknownMatchIs404() {
        http.get().uri("/api/matches/nope/scorecard?atSeq=1").header("X-Real-IP", newIp()).exchange()
                .expectStatus().isNotFound()
                .expectBody().jsonPath("$.error").isEqualTo("MATCH_NOT_FOUND");
    }

    @Test
    void the121stRequestInAMinuteIs429AndOtherHeadersDoNotHelp() {
        bowl(ONE, 1);
        String ip = newIp();
        for (int i = 0; i < 120; i++) {
            ask(1, ip).expectStatus().isOk();
        }
        String wait = http.get().uri("/api/matches/" + MATCH + "/scorecard?atSeq=1").header("X-Real-IP", ip)
                .header("X-Forwarded-For", newIp()).header("CF-Connecting-IP", newIp()).exchange()
                .expectStatus().isEqualTo(429)
                .expectBody().jsonPath("$.error").isEqualTo("RATE_LIMITED")
                .returnResult().getResponseHeaders().getFirst("Retry-After");
        assertThat(Integer.parseInt(wait)).isBetween(1, 60);
        ask(1, newIp()).expectStatus().isOk();
    }

    private MatchDetails at(long seq) {
        return ask(seq, newIp()).expectStatus().isOk()
                .expectBody(MatchDetails.class).returnResult().getResponseBody();
    }

    private void expectOutside(long seq) {
        ask(seq, newIp()).expectStatus().isBadRequest()
                .expectBody().jsonPath("$.error").isEqualTo("INVALID_INPUT")
                .jsonPath("$.message").isEqualTo("atSeq must be a ball of the current match.");
    }

    private RestTestClient.ResponseSpec ask(long seq, String ip) {
        return http.get().uri("/api/matches/" + MATCH + "/scorecard?atSeq=" + seq).header("X-Real-IP", ip).exchange();
    }

    private MatchDetails liveScorecard() {
        return http.get().uri("/api/matches/" + MATCH).exchange()
                .expectBody(MatchDetails.class).returnResult().getResponseBody();
    }

    /** Every request from another fan, so that the limit does not stop the tests. */
    private String newIp() {
        return "10." + random.nextInt(256) + "." + random.nextInt(256) + "." + random.nextInt(256);
    }

    private void bowl(Delivery delivery, int times) {
        MatchService service = service(new DeliveryGenerator(new Random()) {
            @Override
            public GeneratedBall next(MatchState state) {
                return new GeneratedBall(delivery, "push", "covers");
            }
        });
        for (int i = 0; i < times; i++) {
            service.advanceBall(MATCH);
        }
    }

    /** Stores balls like the real one, but tells nobody, because the live feed does not know this match. */
    private MatchService service(DeliveryGenerator generator) {
        return new MatchService(store, generator, overScorer, commentary, transaction, event -> { });
    }

    private static Team team(String name, String p) {
        List<String> players = List.of(p + 1, p + 2, p + 3, p + 4, p + 5, p + 6, p + 7, p + 8, p + 9, p + 10, p + 11);
        return new Team(name, players, players.subList(6, 11));
    }
}
