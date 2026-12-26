package com.krikbuzz.live;

/** Travels through Redis like BallMessage, for everything that is not a ball. json goes to the fans as it is. */
public record FanMessage(String matchId, String json) {
}
