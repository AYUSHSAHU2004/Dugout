package com.krikbuzz.commentary;

import com.krikbuzz.match.Ball;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/** Decides whether a line that an AI just wrote may replace the bank line of a ball. */
@Component
public class LiveLineCheck {

    private static final Pattern CAPITALIZED = Pattern.compile("\\b\\p{Lu}\\p{L}*");

    // Words that often start a live line but are not in the bank.
    private static final Set<String> CRIES = Set.of("wow", "whoa", "boom", "incredible", "unbelievable", "brilliant",
            "stunning", "amazing", "fantastic", "sensational", "enormous", "disaster", "heartbreak");

    private final Set<String> knownWords;

    public LiveLineCheck(CommentaryBank bank) {
        this.knownWords = bank.vocabulary();
    }

    /**
     * What is wrong with the line, or null if it is good. The names of this ball become placeholders, and then
     * the rules of the bank apply. They refuse every other name, every number except the "six" that was hit,
     * and every word that belongs to another outcome.
     */
    String problem(String line, Ball ball) {
        if (line.contains("{")) {
            return "placeholder";
        }
        String template = LineTemplate.fromLine(line, ball);
        String problem = LineRules.problem(Situation.of(ball), template);
        if (problem != null) {
            return problem;
        }
        // Every sentence starts with a capital letter, so there a wrong name looks like any other word.
        // Only cries and words that also appear in the bank are allowed there.
        Matcher word = CAPITALIZED.matcher(template);
        while (word.find()) {
            String lower = word.group().toLowerCase();
            if (!knownWords.contains(lower) && !CRIES.contains(lower)) {
                return "unknown word at the start of a sentence";
            }
        }
        return null;
    }
}
