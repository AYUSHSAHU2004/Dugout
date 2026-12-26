package com.krikbuzz.chat;

import java.util.List;

/** Oldest first. */
public record ChatHistory(List<ChatMessage> messages) {
}
