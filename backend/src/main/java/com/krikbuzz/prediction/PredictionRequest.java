package com.krikbuzz.prediction;

import tools.jackson.databind.JsonNode;

/** Raw JSON values. With int fields, "3" and 3.7 would quietly become 3 instead of being refused. */
public record PredictionRequest(JsonNode innings, JsonNode over, JsonNode bucket) {
}
