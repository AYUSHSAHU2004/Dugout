package com.krikbuzz.web;

/** The JSON body of every error: {"error":"CODE","message":"human text"}. */
public record ApiError(String error, String message) {
}
