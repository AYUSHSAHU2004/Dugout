package com.krikbuzz.live;

/** What travels through Redis. json is the finished ball JSON, exactly as every fan receives it. */
public record BallMessage(String matchId, long seq, String json) {
}
