package com.krikbuzz.commentary;

import com.krikbuzz.live.CommentaryPublisher;
import com.krikbuzz.live.MatchFeeds;
import com.krikbuzz.llm.LlmRequest;
import com.krikbuzz.llm.LlmService;
import com.krikbuzz.llm.LlmUse;
import com.krikbuzz.match.Ball;
import com.krikbuzz.match.BallCommitted;
import com.krikbuzz.match.MatchStore;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.util.Optional;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Asks an AI for a fresh line after a wicket or a six. The ball is stored and sent before this starts, and it
 * already has its bank line. So whatever goes wrong here, the fans still have a complete ball.
 */
@Component
public class LiveCommentary {

    private static final Logger log = LoggerFactory.getLogger(LiveCommentary.class);
    private static final Duration TIMEOUT = Duration.ofSeconds(3);
    private static final int MAX_WAITING_BALLS = 5;
    // Enough for one line and the few hidden thoughts of the model.
    private static final int MAX_TOKENS = 400;
    // With 0, almost every line has the same words.
    private static final double TEMPERATURE = 0.8;

    private static final String INSTRUCTIONS = """
            You are the TV cricket commentator everybody loves: excited, warm, full of life. The user turn is the \
            JSON of one ball, a six or a wicket. Write the one line you shout into the microphone.

            Who is who: the bowler bowls the ball, the batter hits it. On a wicket, playerOut is out, and the \
            fielder took the catch or threw the ball in.

            The line has two parts: a short cry of joy or shock in your own words, then a full sentence that says \
            what happened, with the names. Never a dry report such as "Caught by <fielder>, <batter> is out."
            For example, but say it in your own way, with a different opening and different verbs each time:
            Six: "Oh, that is enormous! <batter> gets hold of the <shot>, and it sails over <zone> for six." or \
            "<bowler> can only watch! <batter> launches the <shot> way over <zone>. Six!"
            Caught: "Up in the air, and taken! <fielder> stays calm at <zone>, and the <shot> costs <batter> \
            dearly."
            Bowled: "Right through the gate! <batter> misses the drive, and is bowled by <bowler>."
            Run out: "Oh no, trouble in the middle! <fielder> is too quick at <zone>, and <playerOut> is run out."

            - 60 to 120 characters. Correct, natural grammar.
            - Use only facts from the JSON. Never mention the score, the over, a target, a team, the kind of \
            delivery, or anything that happened before.
            - No digits and no number words. Only for runsBat 6, say "six".
            - Write the names exactly as in the JSON. Never name the nonStriker unless playerOut is the same person.
            - Use the shot and the zone from the JSON, and no other shot or place. "missed flick" means that the \
            batter misses the flick. If the zone is "straight", say "the straight boundary".
            - If extraType is "noball", say "no-ball" as well.
            - On a wicket, say how: caught, bowled, stumped, lbw, "run out" or "hit wicket".
            - No "he", "she", "his" or "her". No emoji, no quotes, no words in capitals.
            Reply with only this JSON: {"line":"..."}""";

    private final MatchFeeds feeds;
    private final LlmService llm;
    private final LiveLineCheck check;
    private final MatchStore store;
    private final CommentaryPublisher publisher;
    private final JsonMapper json;

    // One thread of its own and a short queue. If the queue is full, the ball keeps its bank line.
    private final ThreadPoolExecutor worker = new ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(MAX_WAITING_BALLS), Thread.ofVirtual().factory(),
            (task, executor) -> log.info("Live commentary: skipped, too many balls are waiting"));

    public LiveCommentary(MatchFeeds feeds, LlmService llm, LiveLineCheck check, MatchStore store,
                          CommentaryPublisher publisher, JsonMapper json) {
        this.feeds = feeds;
        this.llm = llm;
        this.check = check;
        this.store = store;
        this.publisher = publisher;
        this.json = json;
    }

    /** Runs on the thread of the match, so it only puts the ball into the queue. */
    @EventListener
    public void onBallCommitted(BallCommitted event) {
        Ball ball = event.ball();
        boolean bigMoment = ball.wicket() != null || ball.runsBat() == 6;
        if (bigMoment && feeds.find(ball.matchId()).clientCount() > 0) {
            worker.execute(() -> replaceLine(ball));
        }
    }

    private void replaceLine(Ball ball) {
        try {
            String data = json.writeValueAsString(ball.withCommentary(null));
            Optional<String> line = llm
                    .ask(LlmUse.COMMENTARY, new LlmRequest(INSTRUCTIONS, data, MAX_TOKENS, TEMPERATURE, true), TIMEOUT)
                    .flatMap(this::readLine);
            if (line.isEmpty()) {
                return;
            }
            String problem = check.problem(line.get(), ball);
            if (problem != null) {
                log.info("Live commentary: line for ball {} refused ({})", ball.seq(), problem);
                return;
            }
            // First the database, so that an instance that reads the ball from there also gets the new line.
            store.saveLiveCommentary(ball.matchId(), ball.seq(), line.get());
            publisher.send(ball.matchId(), ball.seq(), line.get());
        } catch (RuntimeException e) {
            log.warn("Live commentary for ball {} failed", ball.seq(), e);
        }
    }

    /** Accepts only {"line":"..."}. */
    private Optional<String> readLine(String answer) {
        try {
            JsonNode node = json.readTree(answer);
            if (node.isObject() && node.size() == 1 && node.path("line").isString()) {
                return Optional.of(node.get("line").stringValue().strip());
            }
        } catch (JacksonException e) {
            // Not JSON. Handled below.
        }
        log.info("Live commentary: the answer was not usable");
        return Optional.empty();
    }

    @PreDestroy
    void stop() {
        worker.shutdownNow();
    }
}
