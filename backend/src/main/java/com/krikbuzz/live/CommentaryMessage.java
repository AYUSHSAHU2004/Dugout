package com.krikbuzz.live;

/** A live line that replaces the line of ball seq. The same JSON goes through Redis and to the fans. */
public record CommentaryMessage(String type, String matchId, long seq, String text) {
}
