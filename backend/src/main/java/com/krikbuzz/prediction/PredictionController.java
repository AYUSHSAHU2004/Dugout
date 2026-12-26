package com.krikbuzz.prediction;

import com.krikbuzz.match.MatchStore;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** userId is the one JwtFilter read from the token. SecurityConfig lets only logged-in users predict. */
@RestController
@RequestMapping("/api/matches/{id}")
public class PredictionController {

    private final PredictionService service;
    private final PredictionStore predictions;
    private final MatchStore matches;

    public PredictionController(PredictionService service, PredictionStore predictions, MatchStore matches) {
        this.service = service;
        this.predictions = predictions;
        this.matches = matches;
    }

    @PostMapping("/predictions")
    @ResponseStatus(HttpStatus.CREATED)
    public Prediction predict(@PathVariable String id, @AuthenticationPrincipal Long userId,
                              @RequestBody PredictionRequest request) {
        return service.predict(id, userId, request);
    }

    @GetMapping("/predictions/me")
    public MyPredictions mine(@PathVariable String id, @AuthenticationPrincipal Long userId) {
        matches.find(id); // Answers 404 if there is no such match.
        return predictions.findMine(userId, id);
    }

    /** Public, so userId is null without a token. */
    @GetMapping("/leaderboard")
    public Leaderboard leaderboard(@PathVariable String id, @AuthenticationPrincipal Long userId) {
        matches.find(id);
        return predictions.leaderboard(id, userId);
    }
}
