package com.knowledgeassistant.backend.controller;

import com.knowledgeassistant.backend.config.CustomUserDetails;
import com.knowledgeassistant.backend.service.MailChallenges;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/workspace/email")
public class EmailVerificationController {
    private final JdbcTemplate db;
    private final MailChallenges mail;

    public EmailVerificationController(JdbcTemplate db, MailChallenges mail) {
        this.db = db;
        this.mail = mail;
    }

    public record Status(String email, boolean verified, boolean enabled) {}
    public record Confirmation(@NotBlank @Size(max=64) String code) {}

    @GetMapping
    public Status status(@AuthenticationPrincipal CustomUserDetails user) {
        return new Status(user.getUsername(), Boolean.TRUE.equals(db.queryForObject(
                "SELECT verified FROM users WHERE id=?", Boolean.class, user.getId())), mail.enabled());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void send(@AuthenticationPrincipal CustomUserDetails user) {
        mail.issue(user.getUsername(), "verify:" + user.getId());
    }

    @PutMapping
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void confirm(@AuthenticationPrincipal CustomUserDetails user, @Valid @RequestBody Confirmation body) {
        mail.consume(user.getUsername(), "verify:" + user.getId(), body.code());
        if (db.update("UPDATE users SET verified=true WHERE id=? AND email=?",
                user.getId(), user.getUsername()) != 1)
            throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
}
