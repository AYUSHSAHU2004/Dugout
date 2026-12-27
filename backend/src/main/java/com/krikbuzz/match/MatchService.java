package com.krikbuzz.match;

import com.krikbuzz.commentary.CommentaryBank;
import com.krikbuzz.prediction.OverResult;
import com.krikbuzz.prediction.OverScorer;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Phase;
import com.krikbuzz.scoring.ScoreEngine;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class MatchService {

    private final MatchStore store;
    private final DeliveryGenerator generator;
    private final OverScorer overScorer;
    private final CommentaryBank commentary;
    private final TransactionTemplate transaction;
    private final ApplicationEventPublisher events;

    public MatchService(MatchStore store, DeliveryGenerator generator, OverScorer overScorer,
                        CommentaryBank commentary, TransactionTemplate transaction,
                        ApplicationEventPublisher events) {
        this.store = store;
        this.generator = generator;
        this.overScorer = overScorer;
        this.commentary = commentary;
        this.transaction = transaction;
        this.events = events;
    }

    /** The only way a ball is ever created. The scheduler and the simulate endpoint both call this. */
    public Ball advanceBall(String matchId) {
        BallCommitted committed = transaction.execute(status -> createBall(matchId));
        // execute() has committed by now, so whoever hears about the ball can also find it in the database.
        events.publishEvent(committed);
        return committed.ball();
    }

    private BallCommitted createBall(String matchId) {
        // The lock makes simultaneous calls take turns, so each one sees the last_seq of the one before.
        MatchRow match = store.findAndLock(matchId);
        MatchState before = match.state();
        if (before.phase() == Phase.COMPLETE) {
            // Start the next run with the teams swapped, and bowl its first ball right away.
            before = ScoreEngine.start(before.run() + 1, before.battingSecond(), before.battingFirst());
        }

        GeneratedBall generated = generator.next(before);
        MatchState after = ScoreEngine.apply(before, generated.delivery());

        long seq = match.lastSeq() + 1;
        Ball ball = Ball.of(matchId, seq, before, generated, after);
        // The bank is in memory, so this takes no time. Live lines come later, see LiveCommentary.
        ball = store.insertBall(ball.withCommentary(commentary.lineFor(ball)));
        store.updateMatch(matchId, seq, after);
        // In the same transaction, so an over can never be finished without its points, or the other way round.
        OverResult overResult = overScorer.afterBall(matchId, before, generated.delivery(), after);
        boolean inningsEnded = after.innings() != before.innings() || after.phase() == Phase.COMPLETE;
        return new BallCommitted(ball, overResult, inningsEnded);
    }
}
