package com.krikbuzz.prediction;

import com.krikbuzz.IntegrationTest;
import com.krikbuzz.commentary.CommentaryBank;
import com.krikbuzz.match.Ball;
import com.krikbuzz.match.DeliveryGenerator;
import com.krikbuzz.match.GeneratedBall;
import com.krikbuzz.match.MatchService;
import com.krikbuzz.match.MatchStore;
import com.krikbuzz.scoring.Delivery;
import com.krikbuzz.scoring.ExtraType;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Phase;
import com.krikbuzz.scoring.Wicket;
import com.krikbuzz.scoring.WicketKind;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.function.Function;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.client.RestTestClient;
import org.springframework.transaction.support.TransactionTemplate;

/** Bowls exactly the balls that a test asks for, in the sandbox match and through the real MatchService. */
public abstract class SandboxTest extends IntegrationTest {

    protected static final String SANDBOX = "sandbox";
    static final Delivery DOT = runs(0);
    static final Delivery WIDE = new Delivery(0, 1, ExtraType.WIDE, null);

    @Autowired
    protected MatchStore matches;

    @Autowired
    PredictionStore predictions;

    @Autowired
    OverScorer overScorer;

    @Autowired
    CommentaryBank commentary;

    @Autowired
    TransactionTemplate transaction;

    @Autowired
    ApplicationEventPublisher events;

    @Autowired
    protected JdbcTemplate jdbc;

    /** Every test begins with a complete match and no predictions, so the next ball starts a new run. */
    @BeforeEach
    void startClean() {
        jdbc.update("DELETE FROM predictions");
        finishRun();
    }

    protected void finishRun() {
        while (state().phase() != Phase.COMPLETE) {
            bowlWicket();
        }
    }

    protected static Delivery runs(int runsBat) {
        return new Delivery(runsBat, 0, null, null);
    }

    protected MatchState state() {
        return matches.find(SANDBOX).state();
    }

    protected void bowl(Delivery... balls) {
        for (Delivery ball : balls) {
            bowl(state -> ball);
        }
    }

    protected void bowlWicket() {
        bowl(state -> new Delivery(0, 0, null, new Wicket(state.striker(), WicketKind.BOWLED, null)));
    }

    /** One over of 6 legal balls with this many runs in total. */
    void bowlOver(int total) {
        int left = total;
        for (int i = 0; i < 6; i++) {
            int fromThisBall = Math.min(left, 6);
            bowl(runs(fromThisBall));
            left -= fromThisBall;
        }
    }

    private Ball bowl(Function<MatchState, Delivery> next) {
        DeliveryGenerator scripted = new DeliveryGenerator(new Random()) {
            @Override
            public GeneratedBall next(MatchState state) {
                return new GeneratedBall(next.apply(state), "test", "test");
            }
        };
        return new MatchService(matches, scripted, overScorer, commentary, transaction, events).advanceBall(SANDBOX);
    }

    String newFan(String name) {
        return signup(name + "-" + System.nanoTime() + "@example.com").token();
    }

    RestTestClient.ResponseSpec predict(String token, Object innings, Object over, Object bucket) {
        return http.post().uri("/api/matches/sandbox/predictions").header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("innings", innings, "over", over, "bucket", bucket)).exchange();
    }

    void expectLocked(RestTestClient.ResponseSpec response) {
        response.expectStatus().isEqualTo(409).expectBody().jsonPath("$.error").isEqualTo("PREDICTION_LOCKED");
    }

    MyPredictions mine(String token) {
        return http.get().uri("/api/matches/sandbox/predictions/me").header("Authorization", "Bearer " + token)
                .exchange().expectStatus().isOk()
                .expectBody(MyPredictions.class).returnResult().getResponseBody();
    }

    /** Creates users with SQL, because hashing a password for each would take minutes. Returns their ids. */
    List<Long> createUsers(int count) {
        return jdbc.queryForList("""
                INSERT INTO users (email, password_hash, name, role)
                SELECT 'bulk-' || gen_random_uuid() || '@example.com', 'x', 'Bulk ' || n, 'fan'
                FROM generate_series(1, ?) AS n RETURNING id
                """, Long.class, count);
    }
}
