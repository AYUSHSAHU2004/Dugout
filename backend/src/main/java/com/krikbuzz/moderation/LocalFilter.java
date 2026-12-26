package com.krikbuzz.moderation;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

/** The two checks that need no LLM. Both take text from TextNormalizer. */
@Component
public class LocalFilter {

    // Letters of alphabets that our lists do not cover. This also finds a Cyrillic "c" inside an English word.
    private static final Pattern OTHER_ALPHABET = Pattern.compile("[\\p{L}&&[^\\p{IsLatin}\\p{IsDevanagari}]]");
    // "sh*te" or "f***"
    private static final Pattern MASKED_WORD = Pattern.compile("\\p{L}\\*+\\p{L}|(?<!\\p{L})\\p{L}\\*{2}");
    private static final Pattern THREAT = Pattern.compile(String.join("|",
            // "slap you", "kill his family"
            "\\b(kill|murder|shoot|stab|burn|slap|punch|hurt|hunt|hang)( \\S+){0,2} "
                    + "(you|u|yourself|him|himself|her|family|umpire|captain|commentator)\\b",
            // "hope you die", "your family dies"
            "\\b(you|u|he|she|family)( \\S+){0,2} (die|dies|dead)\\b",
            // "tujhe ... maar dunga", in both alphabets
            "(tujhe|tumhe|tumko|tujhko|तुझे|तुम्हें|तुमको|तुझको)( \\S+){0,4} "
                    + "(ma+runga|ma+r dunga|utha lunga|ka+t dunga|jala dunga|dekh lunga|"
                    + "मारूंगा|मार दूंगा|उठा लूंगा|काट दूंगा|जला दूंगा|देख लूंगा)"));

    private static final int BLOCK_AT = 2;

    private final Pattern clearAbuse = WordPattern.anyOf(read("blocked.txt"));
    private final Pattern bad = WordPattern.anyOf(read("suspicious-2.txt"));
    private final Pattern harsh = WordPattern.anyOf(read("suspicious-1.txt"));
    private final Pattern addressed = WordPattern.anyOf(read("addressed.txt"));

    /** Step 1: words and phrases that are always abuse. Everything in doubt is left to the LLM. */
    boolean isClearAbuse(String normalized) {
        return clearAbuse.matcher(normalized).find();
    }

    /**
     * Step 3, when the LLM gives no answer. It is stricter on purpose: 2 points are enough to block.
     * A harsh word is 1 point, and speaking to somebody in the same message is 1 more. So "useless shot"
     * passes and "you are useless" does not.
     */
    boolean looksAbusive(String normalized) {
        int points = 2 * count(bad, normalized) + 2 * count(MASKED_WORD, normalized)
                + 2 * count(THREAT, normalized) + 2 * count(OTHER_ALPHABET, normalized);
        int harshWords = count(harsh, normalized);
        if (harshWords > 0) {
            points += harshWords + (addressed.matcher(normalized).find() ? 1 : 0);
        }
        return points >= BLOCK_AT;
    }

    private static int count(Pattern pattern, String text) {
        Matcher matcher = pattern.matcher(text);
        int count = 0;
        while (matcher.find()) {
            count++;
        }
        return count;
    }

    /** One word or phrase per line. Lines with # are comments. */
    private static List<String> read(String file) {
        try {
            return new ClassPathResource("moderation/" + file).getContentAsString(StandardCharsets.UTF_8).lines()
                    .map(String::strip)
                    .filter(line -> !line.isEmpty() && !line.startsWith("#"))
                    .toList();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
