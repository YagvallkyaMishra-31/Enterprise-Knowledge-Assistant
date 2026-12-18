package com.knowledgeassistant.backend.controller;

import com.knowledgeassistant.backend.dto.HealthResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Liveness probe for the Spring Boot backend. */
@RestController
@RequestMapping("/api")
public class HealthController {

    private final java.util.Optional<DemoController> demo;
    private volatile boolean initialized;

    public HealthController(java.util.Optional<DemoController> demo) {
        this.demo = demo;
    }

    @GetMapping("/health")
    public ResponseEntity<HealthResponse> health() {
        // Only hit the database until initial indexing succeeds. Repeated load
        // balancer probes must not keep the serverless database awake.
        if (!initialized && demo.isPresent()) {
            if (!demo.get().ready()) return ResponseEntity.status(503).body(new HealthResponse("STARTING"));
            initialized = true;
        }
        return ResponseEntity.ok(new HealthResponse("UP"));
    }
}
