package com.krikbuzz.moderation;

import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Turns a list of words and phrases into one pattern that also finds them in disguise.
 *
 * "bad" becomes b+ gap [a*]+ gap d+, where gap is any number of spaces, dots, dashes and underscores. So it matches
 * "bad", "baaad", "b.a.d", "b a d" and "b*d". It matches whole words only, so "badge" is not hit.
 */
final class WordPattern {

    private static final String GAP = "[ ._\\-]*";
    // The apostrophe is here because of texts like "the batter's hit".
    private static final String WORD_START = "(?<![\\p{L}\\p{M}\\p{N}'])";
    private static final String WORD_END = "(?:e?s)?(?![\\p{L}\\p{M}\\p{N}])";

    private WordPattern() {
    }

    static Pattern anyOf(List<String> words) {
        return Pattern.compile(words.stream()
                .map(WordPattern::disguised)
                .collect(Collectors.joining("|", WORD_START + "(?:", ")" + WORD_END)));
    }

    private static String disguised(String word) {
        // The gaps already allow spaces between all letters, so a phrase needs no spaces of its own.
        String letters = TextNormalizer.normalize(word).replace(" ", "");
        StringBuilder pattern = new StringBuilder();
        for (int i = 0; i < letters.length(); i++) {
            char letter = letters.charAt(i);
            if (letter == '\'') {
                pattern.append("'?");
            } else if (i == 0) {
                pattern.append(letter).append('+');
            } else if (i == letters.length() - 1) {
                pattern.append(GAP).append(letter).append('+');
            } else {
                pattern.append(GAP).append('[').append(letter).append("*]+");
            }
        }
        return pattern.toString();
    }
}
