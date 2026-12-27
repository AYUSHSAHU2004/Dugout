package com.krikbuzz.live;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.IntegrationTest;
import com.krikbuzz.match.Ball;
import com.krikbuzz.match.BallsResponse;
import com.krikbuzz.match.MatchService;
import com.krikbuzz.match.MatchStore;
import java.util.stream.LongStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.json.JsonMapper;

/** A match with 3500 balls. All of them stay in the database, and only the newest 3000 are replayed. */
class OldBallsTest extends IntegrationTest {

    @Autowired
    MatchStore store;

    @Autowired
    MatchService matchService;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    JsonMapper json;

    /** Copies one real ball 3500 times, because bowling them one by one would take a minute. */
    @BeforeEach
    void createLongMatch() {
        Ball ball = matchService.advanceBall("sandbox");
        jdbc.update("""
                INSERT INTO matches (id, title, team_a, team_b, status, state, last_seq, run)
                SELECT 'long', title, team_a, team_b, status, state, 3500, run FROM matches WHERE id = 'sandbox'
                """);
        jdbc.update("""
                INSERT INTO balls (match_id, seq, run, innings, over_no, ball_in_over, legal, payload)
                SELECT 'long', n, run, innings, over_no, ball_in_over, legal,
                       payload || jsonb_build_object('matchId', 'long', 'seq', n)
                FROM balls, generate_series(1, 3500) AS n WHERE match_id = 'sandbox' AND seq = ?
                """, ball.seq());
    }

    @AfterEach
    void removeLongMatch() {
        jdbc.update("DELETE FROM balls WHERE match_id = 'long'");
        jdbc.update("DELETE FROM matches WHERE id = 'long'");
    }

    @Test
    void theApiReturnsTheNewest3000AndSaysWhereTheyBegin() {
        BallsResponse all = balls(0);
        assertThat(all.balls()).extracting(Ball::seq)
                .containsExactlyElementsOf(LongStream.rangeClosed(501, 3500).boxed().toList());
        assertThat(all.oldestSeq()).isEqualTo(501);
        assertThat(all.latestSeq()).isEqualTo(3500);

        // The last since with which nothing is missing.
        assertThat(balls(500).balls()).hasSize(3000);
        assertThat(balls(3498).balls()).extracting(Ball::seq).containsExactly(3499L, 3500L);
        assertThat(balls(3498).oldestSeq()).isEqualTo(501);

        assertThat(jdbc.queryForObject("SELECT count(*) FROM balls WHERE match_id = 'long'", Long.class))
                .isEqualTo(3500);
    }

    @Test
    void atStartupOnlyTheNewest3000AreLoaded() {
        MatchFeed feed = new MatchFeed("long", 3500, store, json);
        assertThat(feed.ballsAfter(0).keySet())
                .containsExactlyElementsOf(LongStream.rangeClosed(501, 3500).boxed().toList());
    }

    private BallsResponse balls(long since) {
        return http.get().uri("/api/matches/long/balls?since=" + since).exchange()
                .expectStatus().isOk()
                .expectBody(BallsResponse.class).returnResult().getResponseBody();
    }
}
