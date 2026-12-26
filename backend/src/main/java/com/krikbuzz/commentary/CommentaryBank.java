package com.krikbuzz.commentary;

import com.krikbuzz.match.Ball;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/** Lines that were written in advance by AI models. Gives every ball a line without calling anything. */
@Component
public class CommentaryBank {

    static final String FILE = "commentary/bank.json";

    private static final Logger log = LoggerFactory.getLogger(CommentaryBank.class);
    private static final int BALLS_WITHOUT_REPEAT = 20;

    // Situation key -> lines with placeholders.
    private final Map<String, List<String>> lines;
    // Match id -> the lines of its last 20 balls, oldest first.
    private final Map<String, List<String>> recentLines = new HashMap<>();

    public CommentaryBank(JsonMapper json) throws IOException {
        try (InputStream file = new ClassPathResource(FILE).getInputStream()) {
            this.lines = json.readValue(file, new TypeReference<Map<String, List<String>>>() { });
        }
    }

    /** null if there is no line for this ball. The ball must go out anyway, so this never throws. */
    public synchronized String lineFor(Ball ball) {
        try {
            List<String> recent = recentLines.computeIfAbsent(ball.matchId(), id -> new ArrayList<>());
            String template = pick(optionsFor(Situation.of(ball)), recent);
            String line = LineTemplate.fill(template, ball);
            recent.add(template);
            if (recent.size() > BALLS_WITHOUT_REPEAT) {
                recent.removeFirst();
            }
            return line;
        } catch (RuntimeException e) {
            log.warn("No bank line for ball {} of {}: {}", ball.seq(), ball.matchId(), e.toString());
            return null;
        }
    }

    /** The lines for this shot, or if there are none, the general ones for the outcome. */
    private List<String> optionsFor(Situation situation) {
        List<String> options = lines.getOrDefault(situation.key(), List.of());
        return options.isEmpty() ? lines.get(situation.generalKey()) : options;
    }

    /**
     * A random line that was not used recently. lastIndexOf is -1 for those, so they come before all others.
     * If every line was used recently, it is the one used longest ago.
     */
    private static String pick(List<String> options, List<String> recent) {
        List<String> shuffled = new ArrayList<>(options);
        Collections.shuffle(shuffled);
        return Collections.min(shuffled, Comparator.comparingInt(recent::lastIndexOf));
    }

    Map<String, List<String>> lines() {
        return lines;
    }

    /** All words in the bank, in lower case. A live line may start a sentence only with one of these. */
    Set<String> vocabulary() {
        Set<String> words = new HashSet<>();
        for (List<String> options : lines.values()) {
            for (String line : options) {
                words.addAll(List.of(line.toLowerCase().split("[^\\p{L}]+")));
            }
        }
        return words;
    }
}
