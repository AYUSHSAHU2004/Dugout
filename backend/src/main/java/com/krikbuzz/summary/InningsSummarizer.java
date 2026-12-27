package com.krikbuzz.summary;

import com.krikbuzz.live.FanMessagePublisher;
import com.krikbuzz.live.MatchFeeds;
import com.krikbuzz.match.Ball;
import com.krikbuzz.match.BallCommitted;
import com.krikbuzz.match.MatchRow;
import com.krikbuzz.match.MatchStore;
import com.krikbuzz.match.ScoreInfo;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Phase;
import com.krikbuzz.scoring.ScoreEngine;
import jakarta.annotation.PreDestroy;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Makes one summary for every finished innings, stores it and sends it to the fans. */
@Component
public class InningsSummarizer {

    private static final Logger log = LoggerFactory.getLogger(InningsSummarizer.class);

    private final MatchStore matches;
    private final SummaryStore summaries;
    private final SummaryWriter writer;
    private final MatchFeeds feeds;
    private final FanMessagePublisher publisher;
    private final JsonMapper json;

    // One thread of its own, so the next ball never waits for the AI.
    private final ExecutorService worker = Executors.newSingleThreadExecutor(Thread.ofVirtual().factory());

    public InningsSummarizer(MatchStore matches, SummaryStore summaries, SummaryWriter writer, MatchFeeds feeds,
                             FanMessagePublisher publisher, JsonMapper json) {
        this.matches = matches;
        this.summaries = summaries;
        this.writer = writer;
        this.feeds = feeds;
        this.publisher = publisher;
        this.json = json;
    }

    /** Runs on the thread of the match after the ball is stored, so it only leaves a task for the worker. */
    @EventListener
    public void onBallCommitted(BallCommitted event) {
        Ball ball = event.ball();
        if (event.inningsEnded()) {
            worker.execute(() -> summarize(ball.matchId(), ball.run(), ball.innings()));
        } else if (event.overResult() != null && ball.over() == 1) {
            // Another instance may have bowled the end of the innings before and crashed before it stored the
            // summary. Now, one over later, a healthy one is long done, so usually this finds it and does nothing.
            if (ball.innings() == 2) {
                worker.execute(() -> summarize(ball.matchId(), ball.run(), 1));
            } else {
                worker.execute(() -> summarize(ball.matchId(), ball.run() - 1, 2));
            }
        }
    }

    /**
     * If the app stopped after the last ball of an innings but before its summary was stored, this makes up for
     * it at the next start. If another instance went on meanwhile, onBallCommitted has done it there.
     */
    @EventListener(ApplicationReadyEvent.class)
    void summarizeNewestFinishedInnings() {
        for (MatchRow match : matches.findAll()) {
            MatchState state = match.state();
            if (state.phase() == Phase.COMPLETE) {
                worker.execute(() -> summarize(match.id(), state.run(), 2));
            } else if (state.innings() == 2) {
                worker.execute(() -> summarize(match.id(), state.run(), 1));
            } else {
                worker.execute(() -> summarize(match.id(), state.run() - 1, 2));
            }
        }
    }

    /** Does nothing if this innings already has its summary, or if it was never played. */
    void summarize(String matchId, int run, int innings) {
        try {
            if (summaries.exists(matchId, run, innings)) {
                return;
            }
            List<Ball> balls = matches.findBallsOfRun(matchId, run, Long.MAX_VALUE).stream()
                    .filter(ball -> ball.innings() == innings).toList();
            if (balls.isEmpty()) {
                return;
            }
            InningsSummary summary = write(matches.find(matchId), balls);
            if (summaries.insert(summary)) {
                publisher.send(matchId, json.writeValueAsString(summary));
            }
        } catch (RuntimeException e) {
            log.warn("No summary for innings {} of run {} of {}", innings, run, matchId, e);
        }
    }

    private InningsSummary write(MatchRow match, List<Ball> balls) {
        InningsFacts facts = InningsFacts.of(balls);
        List<String> players = new ArrayList<>(match.state().battingFirst().players());
        players.addAll(match.state().battingSecond().players());
        boolean watched = feeds.find(match.id()).isWatched();
        List<HighlightLine> lines = writer.write(Highlight.pickThree(facts), players, watched);

        Ball last = balls.getLast();
        ScoreInfo total = facts.total();
        return new InningsSummary("innings_summary", match.id(), last.run(), last.innings(), last.seq(),
                total.battingTeam(), total.runs(), total.wickets(), total.overs(), outcome(match, total), lines);
    }

    /** After innings 1 what the other team needs, and after innings 2 the result. */
    private String outcome(MatchRow match, ScoreInfo total) {
        String otherTeam = total.battingTeam().equals(match.teamA()) ? match.teamB() : match.teamA();
        if (total.target() == null) {
            return otherTeam + " need " + (total.runs() + 1) + " to win";
        }
        return ScoreEngine.resultText(otherTeam, total.battingTeam(), total.target() - 1,
                total.runs(), total.wickets());
    }

    @PreDestroy
    void stop() {
        worker.shutdownNow();
    }
}
