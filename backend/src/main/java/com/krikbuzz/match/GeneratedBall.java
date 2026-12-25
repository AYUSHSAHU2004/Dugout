package com.krikbuzz.match;

import com.krikbuzz.scoring.Delivery;

/** A delivery for the score engine, plus the shot and zone, which do not affect the score. */
public record GeneratedBall(Delivery delivery, String shot, String zone) {
}
