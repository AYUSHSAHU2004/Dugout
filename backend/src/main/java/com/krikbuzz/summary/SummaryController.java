package com.krikbuzz.summary;

import com.krikbuzz.match.MatchStore;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class SummaryController {

    // The feed of the UI shows about one match, so this is more than it can place.
    private static final int NEWEST = 10;

    private final MatchStore matches;
    private final SummaryStore summaries;

    public SummaryController(MatchStore matches, SummaryStore summaries) {
        this.matches = matches;
        this.summaries = summaries;
    }

    @GetMapping("/api/matches/{id}/summary")
    public SummariesResponse newest(@PathVariable String id) {
        matches.find(id); // Answers 404 if there is no such match.
        return new SummariesResponse(summaries.newest(id, NEWEST));
    }
}
