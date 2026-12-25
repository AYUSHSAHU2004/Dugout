package com.krikbuzz.match;

import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

/** STUB. It creates no balls and exists only so that roles can be tested. Phase 4 replaces it. */
@RestController
public class SimulateController {

    @PostMapping("/api/matches/{id}/simulate")
    public Map<String, List<Object>> simulate() {
        return Map.of("balls", List.of());
    }
}
