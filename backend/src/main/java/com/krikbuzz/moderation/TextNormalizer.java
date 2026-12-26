package com.krikbuzz.moderation;

import java.text.Normalizer;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Undoes common tricks to hide a word. The result is only used for checking, and fans never see it. */
final class TextNormalizer {

    // Characters without any width, and marks that only change how the text is drawn.
    private static final Pattern INVISIBLE = Pattern.compile("[\\p{Cf}\\u034F\\uFE0E\\uFE0F]");
    // Only words with a letter in them, so that "455" stays a number.
    private static final Pattern WORD_WITH_LETTER = Pattern.compile("\\S*\\p{L}\\S*");
    private static final Pattern LONG_REPEAT = Pattern.compile("(.)\\1{2,}");

    private static final Map<Character, Character> SWAPS = Map.of(
            '@', 'a', '4', 'a', '3', 'e', '1', 'i', '|', 'i', '0', 'o', '$', 's', '5', 's', '7', 't');

    private TextNormalizer() {
    }

    static String normalize(String text) {
        // NFKC turns special letter shapes, such as the wide ones, into normal letters.
        String result = Normalizer.normalize(text, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
        result = INVISIBLE.matcher(result).replaceAll("");
        result = result.replace('\u2019', '\'');
        // Hindi is often typed without the dot under a letter, and with either of the two nasal signs.
        result = result.replace("\u093C", "").replace('\u0901', '\u0902');
        result = WORD_WITH_LETTER.matcher(result)
                .replaceAll(word -> Matcher.quoteReplacement(undoSwaps(word.group())));
        // "sooooo" becomes "soo", not "so", because some words need their double letter.
        result = LONG_REPEAT.matcher(result).replaceAll("$1$1");
        return result.replaceAll("\\s+", " ").strip();
    }

    private static String undoSwaps(String word) {
        StringBuilder result = new StringBuilder();
        for (char c : word.toCharArray()) {
            result.append(SWAPS.getOrDefault(c, c));
        }
        // An exclamation mark is an "i" inside a word, but not at its end.
        return result.toString().replaceAll("!(?=\\p{L})", "i");
    }
}
