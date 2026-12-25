package com.krikbuzz.match;

import com.krikbuzz.scoring.ScoreEngine;
import com.krikbuzz.scoring.Team;
import jakarta.annotation.PostConstruct;
import java.util.List;
import org.springframework.stereotype.Component;

/** Creates the two matches the first time the app starts. All teams and players are invented. */
@Component
public class MatchSeeder {

    private static final Team MAVERICKS = team("Monsoon Mavericks",
            "Arvan Telke", "Dilip Morwani", "Veer Kasturi", "Raghav Montero", "Kabir Thistle", "Neel Barucha",
            "Omkar Vyasan", "Tarun Quill", "Jai Pellam", "Farid Zomar", "Lakshit Ode");
    private static final Team COMETS = team("Desert Comets",
            "Zayd Corrin", "Milan Ostrava", "Harlan Pike", "Ruben Achari", "Idris Vale", "Theo Marchetti",
            "Samir Dunmore", "Kiran Oakes", "Bastian Rao", "Yusuf Lindqvist", "Arlo Nambiar");
    private static final Team PANDAS = team("Paper Pandas",
            "Asa Birch", "Ben Cedar", "Cy Dogwood", "Dev Elm", "Eli Fern", "Finn Gorse",
            "Gus Hazel", "Hal Ivy", "Ian Juniper", "Jon Kapok", "Kit Larch");
    private static final Team COBRAS = team("Cardboard Cobras",
            "Lou Maple", "Max Nettle", "Ned Oakley", "Oli Pine", "Pat Quince", "Quin Rowan",
            "Ray Sorrel", "Sam Teasel", "Tom Ulmus", "Uri Vetch", "Val Willow");

    private final MatchStore store;

    public MatchSeeder(MatchStore store) {
        this.store = store;
    }

    // Runs after Flyway has made the tables and before the scheduler starts.
    @PostConstruct
    void createMatches() {
        create("demo", "Demo Cup, always live", MAVERICKS, COMETS);
        create("sandbox", "Sandbox, for tests", PANDAS, COBRAS);
    }

    private void create(String id, String title, Team teamA, Team teamB) {
        store.createIfMissing(id, title, teamA.name(), teamB.name(), ScoreEngine.start(1, teamA, teamB));
    }

    /** The players are in batting order, and the last five are the bowlers. */
    private static Team team(String name, String... players) {
        List<String> all = List.of(players);
        return new Team(name, all, all.subList(6, 11));
    }
}
