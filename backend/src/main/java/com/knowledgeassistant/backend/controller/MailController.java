package com.knowledgeassistant.backend.controller;

import com.knowledgeassistant.backend.service.MailChallenges;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import java.util.UUID;

@RestController
@RequestMapping("/api/auth")
public class MailController {
    private final MailChallenges mail;
    private final JdbcTemplate db;
    private final PasswordEncoder encoder;
    public MailController(MailChallenges mail, JdbcTemplate db, PasswordEncoder encoder) {
        this.mail = mail;
        this.db = db;
        this.encoder = encoder;
    }
    public record Challenge(@NotBlank @Email @Size(max=255) String email,
                            @NotNull @Pattern(regexp="register|reset") String purpose) {}
    public record Reset(@NotBlank @Email @Size(max=255) String email,
                        @NotBlank @Size(min=8,max=72) String password, @NotBlank @Size(max=64) String code) {}

    @GetMapping("/mail")
    public boolean available() { return mail.enabled(); }

    @PostMapping("/mail")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void request(@RequestBody @Valid Challenge body) { mail.issue(body.email(), body.purpose()); }

    @PostMapping("/reset")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void reset(@RequestBody @Valid Reset body) {
        mail.consume(body.email(), "reset", body.code());
        UUID id = db.queryForObject("""
            UPDATE users SET password_hash=?,session_epoch=session_epoch+1,updated_at=now()
            WHERE email=? AND verified RETURNING id
            """, UUID.class, encoder.encode(body.password()), body.email());
        db.update("DELETE FROM refresh_tokens WHERE user_id=?", id);
    }
}
