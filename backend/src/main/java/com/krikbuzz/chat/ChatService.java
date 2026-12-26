package com.krikbuzz.chat;

import com.krikbuzz.live.FanMessagePublisher;
import com.krikbuzz.match.MatchStore;
import com.krikbuzz.moderation.Moderator;
import com.krikbuzz.shared.RateLimiter;
import com.krikbuzz.web.ApiException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.Semaphore;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
public class ChatService {

    private static final int MAX_LENGTH = 300;
    private static final int MAX_MESSAGES = 5;
    private static final Duration WINDOW = Duration.ofSeconds(10);

    private final MatchStore matches;
    private final RateLimiter limiter;
    private final Moderator moderator;
    private final ChatStore store;
    private final FanMessagePublisher publisher;
    private final JsonMapper json;

    // At most 2 of the 10 database connections, so that a busy chat never leaves the next ball without one.
    private final Semaphore databaseTurn = new Semaphore(2, true);

    public ChatService(MatchStore matches, RateLimiter limiter, Moderator moderator, ChatStore store,
                       FanMessagePublisher publisher, JsonMapper json) {
        this.matches = matches;
        this.limiter = limiter;
        this.moderator = moderator;
        this.store = store;
        this.publisher = publisher;
        this.json = json;
    }

    public ChatHistory newest(String matchId) {
        matches.find(matchId); // Answers 404 if there is no such match.
        return new ChatHistory(store.newest(matchId));
    }

    public ChatMessage post(String matchId, long userId, ChatRequest request) {
        matches.find(matchId);
        String text = clean(request.text());
        // Before the moderation, so a message counts from the moment it arrives, however long the check takes.
        checkRate(matchId, userId);
        if (!moderator.allows(text)) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "MESSAGE_BLOCKED",
                    "This message was not sent, because it looks abusive. Criticise the cricket, not the people.");
        }
        ChatMessage message = save(matchId, userId, text);
        publisher.send(matchId, json.writeValueAsString(ChatEvent.of(message)));
        return message;
    }

    private String clean(JsonNode value) {
        if (value == null || !value.isString()) {
            throw invalid("text must be a string.");
        }
        String text = value.stringValue().strip();
        // Emoji are two Java characters, but one code point.
        int length = text.codePointCount(0, text.length());
        // "\p{C}" are characters that cannot be seen. A message of only those would look empty.
        if (length > MAX_LENGTH || text.replaceAll("[\\p{C}\\s]", "").isEmpty()) {
            throw invalid("A message must have 1 to 300 characters.");
        }
        // PostgreSQL cannot store the character 0, nor half of an emoji.
        if (text.indexOf('\0') >= 0 || !StandardCharsets.UTF_8.newEncoder().canEncode(text)) {
            throw invalid("This message has characters that cannot be saved.");
        }
        return text;
    }

    private void checkRate(String matchId, long userId) {
        long waitMs = limiter.take("chat:" + matchId + ":" + userId, MAX_MESSAGES, MAX_MESSAGES, WINDOW);
        if (waitMs > 0) {
            long seconds = Math.ceilDiv(waitMs, 1000);
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED",
                    "You are sending messages too fast. Please wait a moment.", seconds);
        }
    }

    private ChatMessage save(String matchId, long userId, String text) {
        databaseTurn.acquireUninterruptibly();
        try {
            return store.insert(matchId, userId, text);
        } catch (DataIntegrityViolationException e) {
            // A valid token of an account that is no longer in the database.
            throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "Please log in to do this.");
        } finally {
            databaseTurn.release();
        }
    }

    private ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_INPUT", message);
    }
}
