package com.knowledgeassistant.backend.controller;

import com.knowledgeassistant.backend.config.CustomUserDetails;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@ConditionalOnProperty(name = {"app.upload.database", "demo.enabled"}, havingValue = "true")
public class AccountController {
    private final JdbcTemplate db;

    public AccountController(JdbcTemplate db) {
        this.db = db;
    }

    @DeleteMapping("/api/account")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal CustomUserDetails principal) {
        db.update("DELETE FROM users WHERE id=? AND email <> 'sample@example.invalid'", principal.getId());
    }
}
