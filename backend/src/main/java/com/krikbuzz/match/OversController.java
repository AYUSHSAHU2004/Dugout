package com.krikbuzz.match;

import com.krikbuzz.scoring.MatchState;
import java.util.ArrayList;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/** The numbers behind the charts. It only reads. */
@RestController
public class OversController {

    private final MatchStore store;

    public OversController(MatchStore store) {
        this.store = store;
    }

    @GetMapping("/api/matches/{id}/overs")
    public OversResponse overs(@PathVariable String id) {
        MatchRow match = store.find(id); // Answers 404 if there is no such match.
        MatchState state = match.state();
        // Only the balls that this row counts. So the overs and the scorecard belong to the same moment.
        List<Ball> balls = store.findBallsOfRun(id, state.run(), match.lastSeq());

        List<InningsOvers> innings = new ArrayList<>();
        innings.add(InningsOvers.of(1, state.battingFirst().name(), null, ballsOf(1, balls)));
        if (state.innings() == 2) {
            innings.add(InningsOvers.of(2, state.battingSecond().name(), state.target(), ballsOf(2, balls)));
        }
        return new OversResponse(state.run(), match.lastSeq(), innings);
    }

    private static List<Ball> ballsOf(int innings, List<Ball> balls) {
        return balls.stream().filter(ball -> ball.innings() == innings).toList();
    }
}
