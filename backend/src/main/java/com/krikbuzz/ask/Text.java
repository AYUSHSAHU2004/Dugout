package com.krikbuzz.ask;

import java.util.List;
import java.util.Locale;

/** Small helpers for writing the answers. */
final class Text {

    private Text() {
    }

    /** "1 run", "2 runs", "2 sixes". */
    static String count(int number, String word) {
        String plural = word.endsWith("x") ? "es" : "s";
        return number + " " + word + (number == 1 ? "" : plural);
    }

    /** "A", "A and B", "A, B and C". */
    static String join(List<String> parts) {
        if (parts.size() == 1) {
            return parts.getFirst();
        }
        return String.join(", ", parts.subList(0, parts.size() - 1)) + " and " + parts.getLast();
    }

    static String twoDecimals(double number) {
        return String.format(Locale.ROOT, "%.2f", number);
    }
}
