package com.krikbuzz.ask;

import tools.jackson.databind.JsonNode;

/** The raw JSON value. With a String field, the number 5 would quietly become "5" instead of being refused. */
public record AskRequest(JsonNode question) {
}
