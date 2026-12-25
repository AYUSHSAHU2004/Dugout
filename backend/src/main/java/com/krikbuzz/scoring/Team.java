package com.krikbuzz.scoring;

import java.util.HashSet;
import java.util.List;

/**
 * players is the batting order. bowlers is the order in which they bowl.
 * Names are used to find a player, so they must be different.
 */
public record Team(String name, List<String> players, List<String> bowlers) {

    public Team {
        players = List.copyOf(players);
        bowlers = List.copyOf(bowlers);
        if (players.size() != 11 || new HashSet<>(players).size() != 11) {
            throw new IllegalArgumentException("A team needs 11 different players");
        }
        // 5 bowlers x 4 overs = 20 overs. With fewer, someone would have to bowl more than 4.
        if (bowlers.size() < 5 || new HashSet<>(bowlers).size() != bowlers.size()) {
            throw new IllegalArgumentException("A team needs at least 5 different bowlers");
        }
        if (!players.containsAll(bowlers)) {
            throw new IllegalArgumentException("Every bowler must be one of the players");
        }
    }
}
