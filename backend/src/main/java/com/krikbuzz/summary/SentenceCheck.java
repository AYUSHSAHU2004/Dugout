package com.krikbuzz.summary;

import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Decides whether a sentence by the AI may be shown for a highlight. It crosses out the facts of the highlight.
 * If a number or a name is still there after that, the AI has added it, and the sentence is refused.
 *
 * The number and its unit are one fact ("45 runs"), so "30 runs from 45 balls" is refused too. The rules are
 * strict on purpose: a good sentence that is refused costs nothing, because there is always the template.
 */
final class SentenceCheck {

    private static final int MAX_LENGTH = 200;
    private static final int IGNORE_CASE = Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE;

    private static final Pattern ALLOWED_CHARACTERS = Pattern.compile("[\\p{L}\\p{N} .,!?'’:;—–-]+");
    private static final Pattern DIGIT = Pattern.compile("\\p{N}");
    private static final Pattern NUMBER_WORD = words("zero|one|ones|two|twos|three|threes|four|fours|five|six|sixes"
            + "|seven|eight|nine|ten|\\w+teen|eleven|twelve|(twen|thir|for|fif|six|seven|eigh|nine)ty|fifties"
            + "|hundreds?|century|centuries|ton|thousands?|dozens?|half|quarter|single|double|triple|couple|first"
            + "|second|third|fourth|fifth|sixth|seventh|eighth|ninth|\\w+teenth|tenth|once|twice|thrice"
            + "|duck|maiden|hat[- ]trick");
    // Things that these facts do not say.
    private static final Pattern OTHER_CLAIM = words("w[io]n|wins|winning|winner|victory|los[et]|loses|losing|defeat"
            + "|tied?|record|average|economy|strike rate|run rate|boundary|boundaries|unbeaten|undefeated|not out"
            + "|match|game|series|season|career|history|ever|total|chase|target"
            + "|bowled|caught|catch|lbw|stumped|run out|captain|he|she|his|him|her|hers");

    private static final Pattern CAPITALIZED = Pattern.compile("\\p{Lu}[\\p{L}'’]*");
    // Words that may begin a sentence. Any other word with a capital letter could be a name.
    private static final Set<String> NO_NAMES = Set.of("a", "an", "the", "it", "in", "at", "on", "with", "when",
            "while", "after", "before", "until", "and", "but", "as", "for", "from", "by", "no", "nobody",
            "not", "just", "what", "that", "this", "then", "there", "together", "everything", "wow", "brilliant",
            "superb", "great", "big", "top", "runs", "scoring");

    private SentenceCheck() {
    }

    private static Pattern words(String words) {
        return Pattern.compile("\\b(" + words + ")\\b", IGNORE_CASE);
    }

    /** What is wrong with the sentence, or null if it is good. players are all players of the match. */
    static String problem(String sentence, Highlight highlight, List<String> players) {
        if (sentence.length() > MAX_LENGTH || !ALLOWED_CHARACTERS.matcher(sentence).matches()) {
            return "length or characters";
        }
        String rest = sentence;
        for (String fact : highlight.facts()) {
            // Not inside a longer word or number: "5 runs" must not be found in "45 runs".
            Pattern exactFact = Pattern.compile("(?<![\\p{L}\\p{N}.,-])" + Pattern.quote(fact) + "(?![\\p{L}\\p{N}])",
                    IGNORE_CASE);
            String without = exactFact.matcher(rest).replaceAll(" ");
            if (without.equals(rest)) {
                return "a fact is missing";
            }
            rest = without;
        }
        if (DIGIT.matcher(rest).find() || NUMBER_WORD.matcher(rest).find()) {
            return "another number";
        }
        if (OTHER_CLAIM.matcher(rest).find()) {
            return "another claim";
        }
        return hasName(rest, players) ? "another name" : null;
    }

    private static boolean hasName(String rest, List<String> players) {
        for (String player : players) {
            // First or last name alone, also without a capital letter.
            if (words(player.replace(' ', '|')).matcher(rest).find()) {
                return true;
            }
        }
        Matcher word = CAPITALIZED.matcher(rest);
        while (word.find()) {
            if (!NO_NAMES.contains(word.group().toLowerCase())) {
                return true;
            }
        }
        return false;
    }
}
