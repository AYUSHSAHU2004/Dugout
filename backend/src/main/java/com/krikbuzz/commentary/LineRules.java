package com.krikbuzz.commentary;

import java.util.List;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Decides whether a line may be shown for a situation. Used for the bank and for live lines, which are turned
 * into a template first. The rules are strict on purpose: a good line that is refused costs nothing, because
 * there is always another one, but a wrong line would be shown as a fact.
 */
final class LineRules {

    private static final int LENGTH_LIMIT = 140;
    private static final String ANY_WORD = "\\w+";
    private static final Pattern PLACEHOLDER = Pattern.compile("\\{(batter|bowler|fielder|zone)}");
    // No digits, so no score and no statistic. No braces, so no unknown placeholder.
    private static final Pattern ALLOWED_CHARACTERS = Pattern.compile("[\\p{L} .,!?'’;:—–-]+");
    private static final Pattern CAPITALIZED = Pattern.compile("\\b\\p{Lu}\\p{L}*");

    private static final Pattern FIELD_POSITIONS = words("mid[- ]?on|mid[- ]?off|covers?(?! driv)|point|long[- ]?off"
            + "|long[- ]?on|square leg|mid-?wicket|fine leg|third man|slip");

    /** These words may only be used in the situations for which allowedIn is true. */
    private record Rule(String name, Pattern words, Predicate<Situation> allowedIn) {
    }

    private static final Predicate<Situation> NEVER = s -> false;

    private static final List<Rule> RULES = List.of(
            // Numbers and statistics
            rule("number word", "zero|one|ones|two|twos|three|threes|five|seven|eight|nine|ten|eleven|twelve"
                    + "|twenty|thirty|forty|fifty|hundred|century|dozen|half|single|singles|double|couple|pair|brace"
                    + "|triple|treble|first|second|third|fourth|fifth|sixth|once|twice|hat[- ]trick", NEVER),
            rule("statistic", "score|scoreboard|total|(?<!hits the )target|average|strike rate|run rate|overs|innings"
                    + "|partnership|record|maiden|tally|chase|win|wins|victory|another|(four|six) more|in a row"
                    + "|back[- ]to[- ]back", NEVER),
            // Things that the ball data does not say
            rule("invented delivery", "yorker|bouncer|googly|spinner|spin|seamer|seam|pace|full toss|leg[- ]?break"
                    + "|off[- ]?break|cutter|slower|short ball|free hit", NEVER),
            rule("pronoun", "he|him|his|she|her|hers", NEVER),
            // Wickets
            rule("wicket", "(?<!miss )out|wicket|dismissed|dismissal|departs|gone|falls|stumps|bails|timber",
                    Situation::isWicket),
            rule("caught", "caught|catch|catches|catching", s -> s.is("caught")),
            // Not "well bowled" and "bowled a no-ball".
            rule("bowled", "(?<!well )bowled(?! an?\\b)|castled", s -> s.is("bowled")),
            rule("lbw", "lbw|leg before", s -> s.is("lbw")),
            rule("stumped", "stumped|stumping", s -> s.is("stumped")),
            rule("run out", "run[- ]out", s -> s.is("run_out")),
            rule("hit wicket", "hit[- ]wicket", s -> s.is("hit_wicket")),
            // Extras
            rule("wide", "wide", s -> s.is("wide")),
            rule("no ball", "no[- ]ball", s -> s.is("noball")),
            rule("bye", "bye|byes", s -> s.is("bye") || s.is("legbye")),
            rule("leg bye", "leg[- ]byes?", s -> s.is("legbye")),
            // Runs
            rule("six", "six|sixer|maximum|the stands|(over|clears|beyond) the (ropes?|boundary|fence)",
                    s -> s.runs() == 6),
            rule("four", "four", s -> s.runs() == 4),
            rule("boundary", "boundary|ropes?|fence", Situation::reachedBoundary),
            rule("no run", "no runs?|dot|dot ball", s -> s.is("runs") && s.runs() == 0),
            rule("one run", "an? (\\w+ )?run", s -> s.runs() == 1 || s.is("run_out")),
            rule("more runs", "(back|return|turn|turns|come|comes) for|(come|comes) back",
                    s -> s.runs() == 2 || s.runs() == 3 || s.is("run_out")),
            rule("running", "running|scamper\\w*|jog|jogs|sprint\\w*|trot\\w*|cross|crosses|dash\\w*",
                    s -> (s.runs() >= 1 && s.runs() <= 3) || s.is("run_out")),
            // Shots
            shot("defen\\w+|block\\w*", "defence"), shot("driv\\w+|drove", "drive"), shot("push\\w*", "push"),
            shot("cut|cuts|cutting", "cut"), shot("late cuts?", "late cut"), shot("pull\\w*", "pull"),
            shot("flick\\w*", "flick"), shot("sweep\\w*|swept", "sweep"), shot("slog\\w*", "slog"),
            shot("glanc\\w+", "glance"), shot("hook\\w*", "hook"), shot("nudg\\w+", "nudge"),
            shot("steer\\w*", "steer"), shot("edg\\w+|nick\\w*", "edge"), shot("loft\\w*", "lofted"),
            shot("leaves (it|that)|leaves? alone", "leave"));

    private LineRules() {
    }

    private static Rule rule(String name, String words, Predicate<Situation> allowedIn) {
        return new Rule(name, words(words), allowedIn);
    }

    private static Rule shot(String words, String shot) {
        return rule("other shot", words, s -> s.shot().contains(shot));
    }

    private static Pattern words(String words) {
        return Pattern.compile("\\b(" + words + ")\\b", Pattern.CASE_INSENSITIVE);
    }

    /** What is wrong with the line, or null if it may be shown. */
    static String problem(Situation situation, String template) {
        if (template.isBlank() || template.length() >= LENGTH_LIMIT) {
            return "length";
        }
        if (template.contains("{fielder}") && !hasFielder(situation)) {
            return "placeholder";
        }
        String text = PLACEHOLDER.matcher(template).replaceAll("");
        if (!ALLOWED_CHARACTERS.matcher(text).matches()) {
            return "digit, symbol or unknown placeholder";
        }
        if (hasNameInside(template)) {
            return "name";
        }
        if (FIELD_POSITIONS.matcher(text).find()) {
            return "field position not as {zone}";
        }
        for (Rule rule : RULES) {
            if (!rule.allowedIn().test(situation) && rule.words().matcher(text).find()) {
                return rule.name();
            }
        }
        boolean complete = words(neededForOutcome(situation)).matcher(text).find()
                && words(neededForRuns(situation)).matcher(text).find();
        return complete ? null : "outcome is missing";
    }

    /** Without one of these words, a line does not make clear what happened. */
    private static String neededForOutcome(Situation situation) {
        return switch (situation.outcome()) {
            case "caught" -> "caught|catch|catches|held|holds|takes|taken|pouche[sd]|grab(s|bed)|snatche[sd]"
                    + "|safe hands";
            case "bowled" -> "bowled|castled|stumps|bails|timber";
            case "lbw" -> "lbw|leg before";
            case "stumped" -> "stumped|stumping";
            case "hit_wicket" -> "hit[- ]wicket";
            case "run_out" -> "run[- ]out";
            case "wide" -> "wide";
            case "noball" -> "no[- ]ball";
            case "bye" -> "byes?";
            case "legbye" -> "leg[- ]byes?";
            default -> ANY_WORD;
        };
    }

    private static String neededForRuns(Situation situation) {
        if (situation.runs() == 6) {
            return "six|maximum";
        }
        return situation.reachedBoundary() ? "four|boundary|ropes?|fence" : ANY_WORD;
    }

    private static boolean hasFielder(Situation situation) {
        return situation.is("caught") || situation.is("stumped") || situation.is("run_out");
    }

    /** A capital letter in the middle of a sentence is a name, and all allowed names are placeholders here. */
    private static boolean hasNameInside(String template) {
        Matcher word = CAPITALIZED.matcher(template);
        while (word.find()) {
            if (!startsSentence(template, word.start()) && !word.group().equals("LBW")) {
                return true;
            }
        }
        return false;
    }

    static boolean startsSentence(String text, int position) {
        return text.substring(0, position).matches("|.*[.!?] ");
    }

    static boolean isFieldPosition(String zone) {
        return FIELD_POSITIONS.matcher(zone).matches();
    }
}
