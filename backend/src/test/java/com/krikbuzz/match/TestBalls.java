package com.krikbuzz.match;

import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.scoring.Phase;
import com.krikbuzz.scoring.ScoreEngine;
import com.krikbuzz.scoring.Team;
import java.util.List;
import java.util.Random;
import java.util.function.Consumer;

/** Balls from the real generator and score engine, without Spring and a database. */
public final class TestBalls {

    private static final Team MAVERICKS = team("Monsoon Mavericks",
            "Arvan Telke", "Dilip Morwani", "Veer Kasturi", "Raghav Montero", "Kabir Thistle", "Neel Barucha",
            "Omkar Vyasan", "Tarun Quill", "Jai Pellam", "Farid Zomar", "Lakshit Ode");
    private static final Team COMETS = team("Desert Comets",
            "Zayd Corrin", "Milan Ostrava", "Harlan Pike", "Ruben Achari", "Idris Vale", "Theo Marchetti",
            "Samir Dunmore", "Kiran Oakes", "Bastian Rao", "Yusuf Lindqvist", "Arlo Nambiar");

    private TestBalls() {
    }

    /** The same seed always gives the same balls. */
    public static void bowl(int count, long seed, Consumer<Ball> each) {
        DeliveryGenerator generator = new DeliveryGenerator(new Random(seed));
        MatchState state = ScoreEngine.start(1, MAVERICKS, COMETS);
        for (int seq = 1; seq <= count; seq++) {
            if (state.phase() == Phase.COMPLETE) {
                state = ScoreEngine.start(state.run() + 1, state.battingSecond(), state.battingFirst());
            }
            GeneratedBall generated = generator.next(state);
            MatchState after = ScoreEngine.apply(state, generated.delivery());
            each.accept(Ball.of("demo", seq, state, generated, after));
            state = after;
        }
    }

    private static Team team(String name, String... players) {
        List<String> all = List.of(players);
        return new Team(name, all, all.subList(6, 11));
    }
}
