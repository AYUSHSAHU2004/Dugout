package com.krikbuzz.chat;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Everybody may read. SecurityConfig lets only logged-in users post. */
@RestController
@RequestMapping("/api/matches/{id}/chat")
public class ChatController {

    private final ChatService service;

    public ChatController(ChatService service) {
        this.service = service;
    }

    @GetMapping
    public ChatHistory newest(@PathVariable String id) {
        return service.newest(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ChatMessage post(@PathVariable String id, @AuthenticationPrincipal Long userId,
                            @RequestBody ChatRequest request) {
        return service.post(id, userId, request);
    }
}
