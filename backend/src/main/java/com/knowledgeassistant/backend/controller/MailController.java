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
        String code = body.code().strip();
        boolean backup = code.matches("rk_[a-f0-9]{48}");
        if (backup) mail.invalidateReset(body.email());
        else mail.consume(body.email(), "reset", code);
        UUID id = db.query("""
            SELECT id FROM users WHERE email=? AND
              ((? AND recovery_digest=?) OR (NOT ? AND verified)) FOR UPDATE
            """, rs -> {
                if (!rs.next()) throw new org.springframework.web.server.ResponseStatusException(HttpStatus.BAD_REQUEST);
                return rs.getObject(1, UUID.class);
            }, body.email(), backup, SecurityCenterController.digest(code), backup);
        db.update("""
            UPDATE users SET password_hash=?,session_epoch=session_epoch+1,updated_at=now(),
                password_reset_at=now(),recovery_digest=NULL,recovery_created_at=NULL WHERE id=?
            """, encoder.encode(body.password()), id);
        db.update("DELETE FROM refresh_tokens WHERE user_id=?", id);
    }
}
