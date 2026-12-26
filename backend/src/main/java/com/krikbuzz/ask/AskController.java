package com.krikbuzz.ask;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class AskController {

    private final AskService service;

    public AskController(AskService service) {
        this.service = service;
    }

    /** Public, so userId is null without a token. */
    @PostMapping("/api/matches/{id}/ask")
    public AskAnswer ask(@PathVariable String id, @AuthenticationPrincipal Long userId,
                         @RequestBody AskRequest request, HttpServletRequest http) {
        return service.ask(id, userId, http.getRemoteAddr(), request);
    }
}
