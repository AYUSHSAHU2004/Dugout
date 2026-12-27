package com.krikbuzz.summary;

import java.util.List;

/** Oldest first. */
public record SummariesResponse(List<InningsSummary> summaries) {
}
