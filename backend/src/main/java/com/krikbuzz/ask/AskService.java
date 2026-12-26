package com.krikbuzz.ask;

import com.krikbuzz.match.MatchRow;
import com.krikbuzz.match.MatchStore;
import com.krikbuzz.shared.RateLimiter;
import com.krikbuzz.web.ApiException;
import java.time.Duration;
import java.util.Optional;
import java.util.concurrent.Semaphore;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

@Service
public class AskService {

    private static final int MAX_LENGTH = 300;
    private static final int MAX_QUESTIONS = 10;
    private static final Duration WINDOW = Duration.ofMinutes(1);

    private final MatchStore matches;
    private final RateLimiter limiter;
    private final KeywordRouter keywords;
    private final LlmRouter llm;

    // At most 2 of the 10 database connections, so that many questions never leave the next ball without one.
    private final Semaphore databaseTurn = new Semaphore(2, true);

    AskService(MatchStore matches, RateLimiter limiter, KeywordRouter keywords, LlmRouter llm) {
        this.matches = matches;
        this.limiter = limiter;
        this.keywords = keywords;
        this.llm = llm;
    }

    /** userId is null for a guest. Then the limit counts for the IP. */
    public AskAnswer ask(String matchId, Long userId, String ip, AskRequest request) {
        MatchRow match = matches.find(matchId); // Answers 404 if there is no such match.
        String question = clean(request.question());
        checkRate(userId == null ? "ip:" + ip : "user:" + userId);

        Optional<Query> query = keywords.route(Names.wordsOf(question));
        if (query.isEmpty()) {
            query = llm.route(match, question);
        }
        // Read only now, because the LLM can take seconds and the match goes on in the meantime.
        Snapshot now = readSnapshot(matchId);
        return query.isEmpty() ? Answerer.notUnderstood(now) : Answerer.answer(now, query.get());
    }

    private String clean(JsonNode value) {
        if (value == null || !value.isString()) {
            throw invalid("question must be a string.");
        }
        String question = value.stringValue().strip();
        // Emoji are two Java characters, but one code point.
        int length = question.codePointCount(0, question.length());
        if (length < 1 || length > MAX_LENGTH) {
            throw invalid("A question must have 1 to 300 characters.");
        }
        return question;
    }

    private void checkRate(String who) {
        long waitMs = limiter.take("ask:" + who, MAX_QUESTIONS, MAX_QUESTIONS, WINDOW);
        if (waitMs > 0) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED",
                    "You can ask 10 questions a minute. Please wait a moment.", Math.ceilDiv(waitMs, 1000L));
        }
    }

    /**
     * The match row says which ball is the last one, and only balls up to it are read. Stored balls never
     * change their numbers. So the scorecard and the balls always belong to the same moment.
     */
    private Snapshot readSnapshot(String matchId) {
        databaseTurn.acquireUninterruptibly();
        try {
            MatchRow match = matches.find(matchId);
            int run = match.state().run();
            return new Snapshot(match, matches.findBallsOfRun(matchId, run, match.lastSeq()),
                    matches.findLastBallOfRun(matchId, run - 1));
        } finally {
            databaseTurn.release();
        }
    }

    private ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_INPUT", message);
    }
}
