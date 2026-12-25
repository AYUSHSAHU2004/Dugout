package com.krikbuzz.live;

import com.krikbuzz.match.MatchDetails;

/** The first message on every connection. latestSeq is the last ball that is counted in the scorecard. */
public record HelloMessage(String type, long latestSeq, MatchDetails match) {
}
