package com.krikbuzz.chat;

import java.time.Instant;

/** What fans see of a message. The email is not part of it. */
public record ChatMessage(long id, String matchId, long userId, String name, String text, Instant createdAt) {
}
