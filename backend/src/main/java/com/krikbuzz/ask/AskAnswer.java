package com.krikbuzz.ask;

/**
 * grounded is true if the answer is made of stored match data, and false if the question was not answered.
 * intent is null if the question was not understood. asOfSeq is the last ball that the answer knows about.
 */
public record AskAnswer(String answer, boolean grounded, Intent intent, long asOfSeq) {
}
