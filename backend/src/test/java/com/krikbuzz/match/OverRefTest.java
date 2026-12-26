package com.krikbuzz.match;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.scoring.Delivery;
import com.krikbuzz.scoring.ExtraType;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Phase;
import com.krikbuzz.scoring.ScoreEngine;
import com.krikbuzz.scoring.Team;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

/** Which over fans can predict at each point of a match. Needs no Spring and no Docker. */
class OverRefTest {

    private static final Delivery DOT = new Delivery(0, 0, null, null);
    private static final Delivery WIDE = new Delivery(0, 1, ExtraType.WIDE, null);

    @Test
    void nextPredictionIsTheNextOverThatHasNotStarted() {
        MatchState state = ScoreEngine.start(7, team("A"), team("B"));
        assertThat(OverRef.next(state)).isEqualTo(new OverRef(7, 1, 1));

        // Even a wide starts the over.
        state = ScoreEngine.apply(state, WIDE);
        assertThat(state.currentOver()).isEqualTo(1);
        assertThat(OverRef.next(state)).isEqualTo(new OverRef(7, 1, 2));

        // Between two overs, the one about to start is still open.
        state = dots(state, 6);
        assertThat(state.currentOver()).isEqualTo(2);
        assertThat(OverRef.next(state)).isEqualTo(new OverRef(7, 1, 2));

        // During over 20 of innings 1, the next over is the first of innings 2.
        state = dots(state, 6 * 18 + 1);
        assertThat(state.currentOver()).isEqualTo(20);
        assertThat(OverRef.next(state)).isEqualTo(new OverRef(7, 2, 1));

        state = dots(state, 5);
        assertThat(state.innings()).isEqualTo(2);
        assertThat(OverRef.next(state)).isEqualTo(new OverRef(7, 2, 1));

        // During the last over of the match, the next over is the first of the next run.
        state = dots(state, 6 * 19 + 1);
        assertThat(OverRef.next(state)).isEqualTo(new OverRef(8, 1, 1));

        state = dots(state, 5);
        assertThat(state.phase()).isEqualTo(Phase.COMPLETE);
        assertThat(state.currentOver()).isEqualTo(20);
        assertThat(OverRef.next(state)).isEqualTo(new OverRef(8, 1, 1));
    }

    private MatchState dots(MatchState state, int count) {
        for (int i = 0; i < count; i++) {
            state = ScoreEngine.apply(state, DOT);
        }
        return state;
    }

    private Team team(String prefix) {
        List<String> players = IntStream.rangeClosed(1, 11).mapToObj(i -> prefix + i).toList();
        return new Team("Team " + prefix, players, players.subList(6, 11));
    }
}
