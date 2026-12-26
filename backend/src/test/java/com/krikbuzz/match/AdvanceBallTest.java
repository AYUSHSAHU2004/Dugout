package com.krikbuzz.match;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.krikbuzz.IntegrationTest;
import com.krikbuzz.commentary.CommentaryBank;
import com.krikbuzz.prediction.OverScorer;
import com.krikbuzz.scoring.Delivery;
import com.krikbuzz.scoring.ExtraType;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.ScoreEngine;
import com.krikbuzz.scoring.Wicket;
import com.krikbuzz.scoring.WicketKind;
import com.krikbuzz.web.ApiException;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.LongStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

class AdvanceBallTest extends IntegrationTest {

    private static final String SANDBOX = "sandbox";

    @Autowired
    MatchService matchService;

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

    @Test
    void tenParallelCallsGiveTenConsecutiveSeqs() throws Exception {
        long before = store.find(SANDBOX).lastSeq();
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Ball>> calls = new ArrayList<>();

        try (ExecutorService threads = Executors.newFixedThreadPool(10)) {
            for (int i = 0; i < 10; i++) {
                calls.add(threads.submit(() -> {
                    start.await();
                    return matchService.advanceBall(SANDBOX);
                }));
            }
            start.countDown();
        }

        List<Long> seqs = new ArrayList<>();
        for (Future<Ball> call : calls) {
            seqs.add(call.get().seq());
        }
        List<Long> expected = LongStream.rangeClosed(before + 1, before + 10).boxed().toList();
        assertThat(seqs).containsExactlyInAnyOrderElementsOf(expected);
        assertThat(store.find(SANDBOX).lastSeq()).isEqualTo(before + 10);
        assertThat(store.findBalls(SANDBOX, before, before + 10)).extracting(Ball::seq)
                .containsExactlyElementsOf(expected);
    }

    @Test
    void newServiceResumesFromTheDatabase() {
        Ball last = matchService.advanceBall(SANDBOX);

        // A service made from scratch knows only what is stored, like the app after a restart.
        MatchService restarted = new MatchService(
                store, new DeliveryGenerator(new Random()), overScorer, commentary, transaction, event -> { });
        Ball next = restarted.advanceBall(SANDBOX);

        assertThat(next.seq()).isEqualTo(last.seq() + 1);
        assertThat(next.run()).isGreaterThanOrEqualTo(last.run());
    }

    @Test
    void seqKeepsRisingAcrossALoopAndTheTeamsSwap() {
        MatchRow start = store.find(SANDBOX);
        int run = start.state().run();
        List<Ball> balls = new ArrayList<>();
        do {
            balls.add(matchService.advanceBall(SANDBOX));
        } while (balls.getLast().run() == run);

        for (int i = 0; i < balls.size(); i++) {
            assertThat(balls.get(i).seq()).isEqualTo(start.lastSeq() + 1 + i);
        }
        Ball firstOfNextRun = balls.getLast();
        assertThat(firstOfNextRun.run()).isEqualTo(run + 1);
        assertThat(List.of(firstOfNextRun.innings(), firstOfNextRun.over(), firstOfNextRun.ballInOver()))
                .containsExactly(1, 1, 1);
        assertThat(store.find(SANDBOX).state().battingFirst()).isEqualTo(start.state().battingSecond());
    }

    @Test
    void replayingTheStoredBallsGivesTheStoredScorecard() {
        // Go at least into the second innings of a run.
        MatchRow match;
        do {
            matchService.advanceBall(SANDBOX);
            match = store.find(SANDBOX);
        } while (match.state().innings() != 2 || match.state().secondInnings().legalBalls() < 30);

        MatchState stored = match.state();
        MatchState replayed = ScoreEngine.start(stored.run(), stored.battingFirst(), stored.battingSecond());
        for (Ball ball : store.findBalls(SANDBOX, 0, match.lastSeq())) {
            if (ball.run() == stored.run()) {
                assertThat(ball.batter()).isEqualTo(replayed.striker());
                assertThat(ball.bowler()).isEqualTo(replayed.bowler());
                assertThat(ball.over()).isEqualTo(replayed.currentOver());
                assertThat(ball.ballInOver()).isEqualTo(replayed.thisOver().size() + 1);
                int innings = replayed.innings();
                replayed = ScoreEngine.apply(replayed, toDelivery(ball));
                var score = innings == 1 ? replayed.firstInnings() : replayed.secondInnings();
                assertThat(ball.score().runs()).isEqualTo(score.runs());
                assertThat(ball.score().wickets()).isEqualTo(score.wickets());
                assertThat(ball.score().overs()).isEqualTo(score.oversText());
            }
        }

        assertThat(replayed).isEqualTo(stored);
    }

    @Test
    void eventIsPublishedOnlyAfterTheCommit() {
        List<Integer> visibleRows = new ArrayList<>();
        MatchService service = new MatchService(store, new DeliveryGenerator(new Random()), overScorer, commentary,
                transaction, event -> {
            Ball ball = ((BallCommitted) event).ball();
            // Another thread uses another connection, so it sees the ball only if it is committed.
            visibleRows.add(CompletableFuture.supplyAsync(() -> jdbc.queryForObject(
                    "SELECT count(*) FROM balls WHERE match_id = ? AND seq = ?", Integer.class,
                    ball.matchId(), ball.seq())).join());
        });

        service.advanceBall(SANDBOX);

        assertThat(visibleRows).containsExactly(1);
    }

    @Test
    void failureInTheMiddleLeavesNothingBehind() {
        long before = store.find(SANDBOX).lastSeq();
        MatchService broken = new MatchService(store, new DeliveryGenerator(new Random()) {
            @Override
            public GeneratedBall next(MatchState state) {
                throw new IllegalStateException("broken on purpose");
            }
        }, overScorer, commentary, transaction, event -> { });

        assertThatThrownBy(() -> broken.advanceBall(SANDBOX)).hasMessage("broken on purpose");

        assertThat(store.find(SANDBOX).lastSeq()).isEqualTo(before);
        assertThat(matchService.advanceBall(SANDBOX).seq()).isEqualTo(before + 1);
    }

    @Test
    void unknownMatchIsRefused() {
        assertThatThrownBy(() -> matchService.advanceBall("nope")).isInstanceOf(ApiException.class);
    }

    private Delivery toDelivery(Ball ball) {
        ExtraType extraType = ball.extraType() == null ? null : ExtraType.valueOf(ball.extraType().toUpperCase());
        Wicket wicket = ball.wicket() == null ? null : new Wicket(ball.wicket().playerOut(),
                WicketKind.valueOf(ball.wicket().kind().toUpperCase()), ball.wicket().fielder());
        return new Delivery(ball.runsBat(), ball.extras(), extraType, wicket);
    }
}
