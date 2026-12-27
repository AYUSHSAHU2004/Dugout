package com.krikbuzz.summary;

/** source is "ai", or "template" if our own sentence was used. */
public record HighlightLine(String kind, String text, String source) {
}
