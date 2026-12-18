package com.knowledgeassistant.backend.controller;

import com.knowledgeassistant.backend.config.CustomUserDetails;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.HexFormat;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/workspace/security")
public class SecurityCenterController {
    private final JdbcTemplate db;
    private final PasswordEncoder encoder;
    private final SecureRandom random = new SecureRandom();

    public SecurityCenterController(JdbcTemplate db, PasswordEncoder encoder) {
        this.db = db;
        this.encoder = encoder;
    }

    public record Reauthenticate(@NotBlank @Size(max=72) String password) {}

    static String digest(String key) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(key.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    @GetMapping
    public Map<String,Object> status(@AuthenticationPrincipal CustomUserDetails user) {
        return db.queryForMap("SELECT recovery_created_at, password_reset_at FROM users WHERE id=?", user.getId());
    }

    @PostMapping("/key")
    @Transactional
    public Map<String,String> generate(@AuthenticationPrincipal CustomUserDetails user,
                                       @Valid @RequestBody Reauthenticate body) {
        if (!encoder.matches(body.password(), user.getPassword()))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        byte[] bytes = new byte[24];
        random.nextBytes(bytes);
        String key = "rk_" + HexFormat.of().formatHex(bytes);
        if (db.update("""
                UPDATE users SET recovery_digest=?, recovery_created_at=now()
                WHERE id=? AND session_epoch=? AND password_hash=?
                """, digest(key), user.getId(), user.getSessionEpoch(), user.getPassword()) != 1)
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        return Map.of("key", key);
    }

    @DeleteMapping("/key")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@AuthenticationPrincipal CustomUserDetails user) {
        db.update("UPDATE users SET recovery_digest=NULL,recovery_created_at=NULL WHERE id=? AND session_epoch=?",
                user.getId(), user.getSessionEpoch());
    }

    @DeleteMapping("/sessions")
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revoke(@AuthenticationPrincipal CustomUserDetails user) {
        db.update("UPDATE users SET session_epoch=session_epoch+1 WHERE id=?", user.getId());
        db.update("DELETE FROM refresh_tokens WHERE user_id=?", user.getId());
    }
}
