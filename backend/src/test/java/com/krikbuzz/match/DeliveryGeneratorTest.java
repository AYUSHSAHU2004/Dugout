package com.krikbuzz.match;

import static org.assertj.core.api.Assertions.assertThat;

import com.krikbuzz.scoring.Delivery;
import com.krikbuzz.scoring.ExtraType;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Phase;
import com.krikbuzz.scoring.ScoreEngine;
import com.krikbuzz.scoring.Team;
import com.krikbuzz.scoring.WicketKind;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

/** Needs no Spring and no Docker. */
class DeliveryGeneratorTest {

    private static final Team A = team("A");
    private static final Team B = team("B");

    @Test
    void matchesLookLikeRealT20Matches() {
        DeliveryGenerator generator = new DeliveryGenerator(new Random(1));
        Set<Object> seen = new HashSet<>();
        int firstInningsRuns = 0;
        int firstInningsWickets = 0;
        int matches = 300;

        for (int run = 1; run <= matches; run++) {
            MatchState state = ScoreEngine.start(run, A, B);
            while (state.phase() == Phase.LIVE) {
                GeneratedBall ball = generator.next(state);
                Delivery d = ball.delivery();
                MatchState after = ScoreEngine.apply(state, d);

                checkShotFitsOutcome(ball);
                // The engine ignores a wicket after the winning run, so the generator must never create one.
                int before = state.innings() == 1 ? state.firstInnings().wickets() : state.secondInnings().wickets();
                int now = state.innings() == 1 ? after.firstInnings().wickets() : after.secondInnings().wickets();
                assertThat(now - before).isEqualTo(d.wicket() == null ? 0 : 1);

                seen.add(d.wicket() != null ? d.wicket().kind() : d.extraType() != null ? d.extraType() : d.runsBat());
                state = after;
            }
            firstInningsRuns += state.firstInnings().runs();
            firstInningsWickets += state.firstInnings().wickets();
        }

        assertThat(seen).contains(0, 1, 2, 3, 4, 6).contains((Object[]) ExtraType.values())
                .contains((Object[]) WicketKind.values());
        assertThat(firstInningsRuns / matches).isBetween(135, 180);
        assertThat(firstInningsWickets / matches).isBetween(4, 7);
    }

    private void checkShotFitsOutcome(GeneratedBall ball) {
        Delivery d = ball.delivery();
        assertThat(ball.shot()).isNotBlank();
        assertThat(ball.zone()).isNotBlank();
        if (d.runsBat() == 6) {
            assertThat(ball.shot()).isIn("lofted drive", "slog sweep", "pull", "hook");
        }
        if (d.runsBat() > 0) {
            assertThat(ball.zone()).isNotIn("keeper", "stumps", "pads", "pitch");
            assertThat(ball.shot()).isNotIn("defence", "leave", "play and miss");
        }
        if (d.wicket() != null && d.wicket().kind() == WicketKind.BOWLED) {
            assertThat(ball.zone()).isEqualTo("stumps");
        }
        if (d.extraType() == ExtraType.WIDE) {
            assertThat(ball.shot()).isEqualTo("leave");
        }
    }

    private static Team team(String prefix) {
        List<String> players = IntStream.rangeClosed(1, 11).mapToObj(i -> prefix + i).toList();
        return new Team("Team " + prefix, players, players.subList(6, 11));
    }
}
