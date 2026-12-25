package com.krikbuzz.match;

import java.util.List;

public record BallsResponse(List<Ball> balls, long oldestSeq, long latestSeq) {
}
