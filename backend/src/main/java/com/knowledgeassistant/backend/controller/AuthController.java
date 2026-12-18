package com.knowledgeassistant.backend.controller;

import com.knowledgeassistant.backend.dto.AuthResponse;
import com.knowledgeassistant.backend.dto.LoginRequest;
import com.knowledgeassistant.backend.dto.RefreshRequest;
import com.knowledgeassistant.backend.dto.RegisterRequest;
import com.knowledgeassistant.backend.service.AuthService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Controller for authentication and token management. */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final java.util.Optional<com.knowledgeassistant.backend.config.WorkspacePolicy> policy;

    public AuthController(AuthService authService,
            java.util.Optional<com.knowledgeassistant.backend.config.WorkspacePolicy> policy) {
        this.policy = policy;
        this.authService = authService;
    }

    @PostMapping("/register")
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<AuthResponse> register(@Valid @RequestBody RegisterRequest request) {
        policy.ifPresent(p -> p.checkRegistration(request.consent()));
        return ResponseEntity.status(HttpStatus.CREATED).body(authService.register(request));
    }

    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(@Valid @RequestBody LoginRequest request) {
        return ResponseEntity.ok(authService.login(request));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(@Valid @RequestBody RefreshRequest request) {
        authService.logout(request);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/refresh")
    public ResponseEntity<AuthResponse> refresh(@Valid @RequestBody RefreshRequest request) {
        return ResponseEntity.ok(authService.refresh(request));
    }
}
