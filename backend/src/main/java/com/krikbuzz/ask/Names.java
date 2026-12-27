package com.krikbuzz.ask;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Finds players and teams by the words a fan typed. */
final class Names {

    // In a shorter word one other letter makes a different name: "Ben" is not "Ken".
    private static final int MIN_LENGTH_FOR_TYPOS = 4;

    private Names() {
    }

    /** "What's Zayd Corrin's score?" becomes [what, zayd, corrin, score]. */
    static List<String> wordsOf(String text) {
        String clean = Normalizer.normalize(text, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT)
                // Invisible signs that some Hindi keyboards put inside a word.
                .replaceAll("[\\u200C\\u200D]", "")
                .replaceAll("['\u2019]s\\b", "")
                .replaceAll("[^\\p{L}\\p{M}\\p{N}]+", " ")
                .strip();
        for (char digit = '०'; digit <= '९'; digit++) {
            clean = clean.replace(digit, (char) (digit - '०' + '0'));
        }
        return clean.isEmpty() ? List.of() : List.of(clean.split(" "));
    }

    /**
     * The words of the question that name means. The LLM may write a full name or correct a typo, so only
     * the fan's own words are kept. Empty means that the LLM made the name up.
     */
    static List<String> mentioned(String name, List<String> question) {
        List<String> found = new ArrayList<>();
        for (String word : wordsOf(name)) {
            if (question.contains(word)) {
                found.add(word);
            } else {
                question.stream().filter(typed -> isClose(typed, word)).findFirst().ifPresent(found::add);
            }
        }
        return found;
    }

    /** All names that have every one of these words. Typos only count if no name fits exactly. */
    static List<String> find(List<String> words, List<String> names) {
        List<String> exact = names.stream().filter(name -> wordsOf(name).containsAll(words)).toList();
        if (!exact.isEmpty()) {
            return exact;
        }
        return names.stream()
                .filter(name -> words.stream().allMatch(
                        word -> wordsOf(name).stream().anyMatch(part -> isClose(word, part))))
                .toList();
    }

    /** Equal, or one typo apart: a letter too many, missing, wrong, or swapped with the next one. */
    static boolean isClose(String a, String b) {
        if (a.equals(b)) {
            return true;
        }
        if (Math.min(a.length(), b.length()) < MIN_LENGTH_FOR_TYPOS || Math.abs(a.length() - b.length()) > 1) {
            return false;
        }
        int i = 0; // The first letter that differs.
        while (i < a.length() && i < b.length() && a.charAt(i) == b.charAt(i)) {
            i++;
        }
        String restOfA = a.substring(i);
        String restOfB = b.substring(i);
        if (a.length() > b.length()) {
            return restOfA.substring(1).equals(restOfB);
        }
        if (a.length() < b.length()) {
            return restOfB.substring(1).equals(restOfA);
        }
        boolean oneWrong = restOfA.substring(1).equals(restOfB.substring(1));
        boolean twoSwapped = restOfA.length() > 1
                && restOfA.charAt(0) == restOfB.charAt(1) && restOfA.charAt(1) == restOfB.charAt(0)
                && restOfA.substring(2).equals(restOfB.substring(2));
        return oneWrong || twoSwapped;
    }
}
