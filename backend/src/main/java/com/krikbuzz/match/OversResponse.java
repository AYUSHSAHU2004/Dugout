package com.krikbuzz.match;

import java.util.List;

/** The current run, over by over. Made from the stored balls up to lastSeq. */
public record OversResponse(int run, long lastSeq, List<InningsOvers> innings) {
}
