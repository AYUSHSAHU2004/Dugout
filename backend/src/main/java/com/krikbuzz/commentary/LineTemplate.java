package com.krikbuzz.commentary;

import com.krikbuzz.match.Ball;
import java.util.regex.Matcher;

/** Turns a line with placeholders into a finished one, and the other way round. */
final class LineTemplate {

    private LineTemplate() {
    }

    static String fill(String template, Ball ball) {
        String line = template.replace("{batter}", batter(ball)).replace("{bowler}", ball.bowler())
                .replace("{zone}", spokenZone(ball.zone()));
        if (ball.wicket() != null && ball.wicket().fielder() != null) {
            line = line.replace("{fielder}", ball.wicket().fielder());
        }
        if (line.contains("{")) {
            throw new IllegalArgumentException("A placeholder is left over");
        }
        return line;
    }

    /**
     * Puts placeholders where the line names this ball's players or zone. A name that is still there
     * afterwards does not belong to this ball.
     */
    static String fromLine(String line, Ball ball) {
        String template = replaceName(line, batter(ball), "{batter}");
        template = replaceName(template, ball.bowler(), "{bowler}");
        if (ball.wicket() != null && ball.wicket().fielder() != null) {
            template = replaceName(template, ball.wicket().fielder(), "{fielder}");
        }
        String zone = ball.zone().equals("covers") ? "covers?(?! driv)" : ball.zone();
        return LineRules.isFieldPosition(ball.zone()) ? replaceWord(template, zone, "{zone}") : template;
    }

    /** On a wicket, the player who is out. After a run out that can be the batter at the other end. */
    private static String batter(Ball ball) {
        return ball.wicket() == null ? ball.batter() : ball.wicket().playerOut();
    }

    /** The full name first, then the first or last name alone. */
    private static String replaceName(String line, String name, String placeholder) {
        return replaceWord(line, name + "|" + name.replace(" ", "|"), placeholder);
    }

    private static String replaceWord(String line, String words, String placeholder) {
        return line.replaceAll("\\b(" + words + ")\\b", Matcher.quoteReplacement(placeholder));
    }

    /** So that "to {zone}" and "over {zone}" are good English for every zone. */
    static String spokenZone(String zone) {
        return switch (zone) {
            case "pitch", "keeper", "stumps", "pads" -> "the " + zone;
            case "straight" -> "the straight boundary";
            case "covers" -> "cover";
            default -> zone;
        };
    }
}
