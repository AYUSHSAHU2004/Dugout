package com.krikbuzz.prediction;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.scoring.Delivery;
import com.krikbuzz.scoring.ExtraType;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.ScoreEngine;
import com.krikbuzz.scoring.Team;
import com.krikbuzz.scoring.Wicket;
import com.krikbuzz.scoring.WicketKind;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** Needs no Spring and no Docker. */
class PredictionRulesTest {

    private static final int RUN = 7;

    @ParameterizedTest
    @CsvSource({"0,0-5", "5,0-5", "6,6-10", "10,6-10", "11,11+", "40,11+"})
    void bucketEdges(int runs, String bucket) {
        assertThat(PredictionRules.bucketOf(runs)).isEqualTo(bucket);
    }

    @Test
    void anOverIsOpenUntilItsFirstDelivery() {
        MatchState state = ScoreEngine.start(RUN, team("A"), team("B"));
        assertThat(PredictionRules.runFor(state, 1, 1)).isEqualTo(RUN);
        assertThat(PredictionRules.runFor(state, 1, 20)).isEqualTo(RUN);
        assertThat(PredictionRules.runFor(state, 2, 20)).isEqualTo(RUN);

        state = ScoreEngine.apply(state, new Delivery(0, 1, ExtraType.WIDE, null));
        assertThat(PredictionRules.runFor(state, 1, 1)).isNull();
        assertThat(PredictionRules.runFor(state, 1, 2)).isEqualTo(RUN);
    }

    @Test
    void inningsOneIsLockedOnceInningsTwoHasBegun() {
        MatchState state = dots(ScoreEngine.start(RUN, team("A"), team("B")), 6 * 19 + 1);
        // Over 20 of innings 1 is not the last over of the match.
        assertThat(PredictionRules.runFor(state, 1, 1)).isNull();

        state = ScoreEngine.start(RUN, team("A"), team("B"));
        for (int i = 0; i < 10; i++) {
            state = ScoreEngine.apply(state, new Delivery(0, 0, null,
                    new Wicket(state.striker(), WicketKind.BOWLED, null)));
        }
        assertThat(state.innings()).isEqualTo(2);
        assertThat(PredictionRules.runFor(state, 1, 15)).as("never bowled").isNull();
        assertThat(PredictionRules.runFor(state, 2, 1)).isEqualTo(RUN);
    }

    @Test
    void theFirstOverOfTheNextRunOpensInTheLastOver() {
        MatchState state = dots(ScoreEngine.start(RUN, team("A"), team("B")), 120 + 6 * 19 - 1);
        assertThat(state.currentOver()).isEqualTo(19);
        assertThat(PredictionRules.runFor(state, 1, 1)).isNull();

        state = dots(state, 2);
        assertThat(state.currentOver()).isEqualTo(20);
        assertThat(PredictionRules.runFor(state, 1, 1)).isEqualTo(RUN + 1);
        assertThat(PredictionRules.runFor(state, 1, 2)).isNull();
        assertThat(PredictionRules.runFor(state, 2, 20)).isNull();

        state = dots(state, 5);
        assertThat(PredictionRules.runFor(state, 1, 1)).isEqualTo(RUN + 1);
        assertThat(PredictionRules.runFor(state, 2, 20)).isNull();
    }

    private MatchState dots(MatchState state, int count) {
        for (int i = 0; i < count; i++) {
            state = ScoreEngine.apply(state, new Delivery(0, 0, null, null));
        }
        return state;
    }

    private Team team(String prefix) {
        List<String> players = IntStream.rangeClosed(1, 11).mapToObj(i -> prefix + i).toList();
        return new Team("Team " + prefix, players, players.subList(6, 11));
    }
}
