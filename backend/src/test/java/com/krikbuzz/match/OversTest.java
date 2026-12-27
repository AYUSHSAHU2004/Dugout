package com.krikbuzz.match;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.IntegrationTest;
import com.krikbuzz.commentary.CommentaryBank;
import com.krikbuzz.prediction.OverScorer;
import com.krikbuzz.scoring.Delivery;
import com.krikbuzz.scoring.ExtraType;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Overs;
import com.krikbuzz.scoring.Phase;
import com.krikbuzz.scoring.ScoreEngine;
import com.krikbuzz.scoring.Team;
import com.krikbuzz.scoring.Wicket;
import com.krikbuzz.scoring.WicketKind;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

/** GET /overs on a match of its own, whose balls are chosen by the test. */
class OversTest extends IntegrationTest {

    private static final String MATCH = "overs-test";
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
    void beforeTheFirstBallThereIsOneInningsWithoutOvers() {
        OversResponse answer = overs();

        assertThat(answer.run()).isEqualTo(1);
        assertThat(answer.lastSeq()).isZero();
        assertThat(answer.innings()).containsExactly(new InningsOvers(1, "Team A", null, List.of()));
    }

    @Test
    void extrasAndAnUnfinishedOverAreCounted() {
        bowl(1, new Delivery(0, 2, ExtraType.WIDE, null));  // 2 runs, not legal
        bowl(1, new Delivery(4, 1, ExtraType.NOBALL, null)); // 5 runs, 1 of them an extra, not legal
        bowl(1, new Delivery(0, 4, ExtraType.BYE, null));
        bowl(1, new Delivery(0, 1, ExtraType.LEGBYE, null));
        bowl(4, ONE);
        bowl(1, new Delivery(0, 1, ExtraType.WIDE, null)); // Over 2 has begun, without a legal ball.

        assertThat(overs().innings().getFirst().overs()).containsExactly(
                new OverSummary(1, 16, 0, 8, 6, 16, 0),
                new OverSummary(2, 1, 0, 1, 0, 17, 0));
        assertEqualToScorecard();
    }

    @Test
    void allOutInTheMiddleOfAnOver() {
        bowl(3, ONE);
        for (int i = 0; i < 10; i++) {
            String striker = store.find(MATCH).state().striker();
            bowl(1, new Delivery(0, 0, null, new Wicket(striker, WicketKind.BOWLED, null)));
        }

        // Innings 2 has its target, but no ball yet.
        OversResponse answer = overs();
        assertThat(answer.innings().getFirst().overs()).containsExactly(
                new OverSummary(1, 3, 3, 0, 6, 3, 3),
                new OverSummary(2, 0, 6, 0, 6, 3, 9),
                new OverSummary(3, 0, 1, 0, 1, 3, 10));
        assertThat(answer.innings().getLast()).isEqualTo(new InningsOvers(2, "Team B", 4, List.of()));
        assertEqualToScorecard();
    }

    @Test
    void aChaseThatIsWonEarlyStopsAtTheWinningBall() {
        bowl(120, ONE);
        bowl(21, SIX); // 126 of 121 needed, in 3.3 overs.

        assertThat(store.find(MATCH).state().phase()).isEqualTo(Phase.COMPLETE);
        InningsOvers chase = overs().innings().getLast();
        assertThat(chase.target()).isEqualTo(121);
        assertThat(chase.overs()).hasSize(4);
        assertThat(chase.overs().getLast()).isEqualTo(new OverSummary(4, 18, 0, 0, 3, 126, 0));
        assertEqualToScorecard();
    }

    @Test
    void aWicketOnTheWinningBallDoesNotCountHereEither() {
        bowl(120, new Delivery(0, 0, null, null));
        String nonStriker = store.find(MATCH).state().nonStriker();
        bowl(1, new Delivery(1, 0, null, new Wicket(nonStriker, WicketKind.RUN_OUT, "A3")));

        assertThat(overs().innings().getLast().overs()).containsExactly(new OverSummary(1, 1, 0, 0, 1, 1, 0));
        assertEqualToScorecard();
    }

    @Test
    void theNextRunStartsWithoutTheOldOvers() {
        bowl(120, ONE);
        bowl(21, SIX);
        bowl(1, ONE);

        OversResponse answer = overs();
        assertThat(answer.run()).isEqualTo(2);
        assertThat(answer.innings()).containsExactly(
                new InningsOvers(1, "Team B", null, List.of(new OverSummary(1, 1, 0, 0, 1, 1, 0))));
        assertEqualToScorecard();
    }

    @Test
    void realBallsAgreeWithTheScorecardAtEveryMoment() {
        MatchService service = service(new DeliveryGenerator(new Random(7)));
        do {
            service.advanceBall(MATCH);
            assertEqualToScorecard();
        } while (store.find(MATCH).state().phase() != Phase.COMPLETE);
    }

    @Test
    void anUnknownMatchIs404() {
        http.get().uri("/api/matches/nope/overs").exchange()
                .expectStatus().isNotFound()
                .expectBody().jsonPath("$.error").isEqualTo("MATCH_NOT_FOUND");
    }

    /** Adds the overs up again and compares the sums with GET /api/matches/{id}. */
    private void assertEqualToScorecard() {
        List<InningsCard> cards = http.get().uri("/api/matches/" + MATCH).exchange()
                .expectBody(MatchDetails.class).returnResult().getResponseBody().scorecard();
        List<InningsOvers> innings = overs().innings();
        assertThat(innings).hasSameSizeAs(cards);
        for (int i = 0; i < cards.size(); i++) {
            InningsCard card = cards.get(i);
            List<OverSummary> overs = innings.get(i).overs();
            assertThat(innings.get(i).battingTeam()).isEqualTo(card.battingTeam());
            assertThat(overs.stream().mapToInt(OverSummary::runs).sum()).isEqualTo(card.runs());
            assertThat(overs.stream().mapToInt(OverSummary::wickets).sum()).isEqualTo(card.wickets());
            assertThat(overs.stream().mapToInt(OverSummary::extras).sum()).isEqualTo(card.extras());
            assertThat(Overs.text(overs.stream().mapToInt(OverSummary::legalBalls).sum())).isEqualTo(card.overs());
            if (!overs.isEmpty()) {
                assertThat(overs.getLast().totalRuns()).isEqualTo(card.runs());
                assertThat(overs.getLast().totalWickets()).isEqualTo(card.wickets());
            }
        }
    }

    private OversResponse overs() {
        return http.get().uri("/api/matches/" + MATCH + "/overs").exchange()
                .expectStatus().isOk()
                .expectBody(OversResponse.class).returnResult().getResponseBody();
    }

    private void bowl(int times, Delivery delivery) {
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
