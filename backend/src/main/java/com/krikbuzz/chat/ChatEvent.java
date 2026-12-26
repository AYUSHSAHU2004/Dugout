package com.krikbuzz.chat;

import java.time.Instant;

/** A ChatMessage as it goes over the WebSocket, where every message needs a type. */
record ChatEvent(String type, long id, String matchId, long userId, String name, String text, Instant createdAt) {

    static ChatEvent of(ChatMessage message) {
        return new ChatEvent("chat", message.id(), message.matchId(), message.userId(), message.name(),
                message.text(), message.createdAt());
    }
}
