package com.knowledgeassistant.backend.service;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.HexFormat;

@Service
public class MailChallenges {
    private final JdbcTemplate db;
    private final JavaMailSender mail;
    private final String from;
    private final BrevoDelivery delivery;
    private final SecureRandom random = new SecureRandom();

    @org.springframework.beans.factory.annotation.Autowired
    public MailChallenges(JdbcTemplate db, ObjectProvider<JavaMailSender> sender,
                          @Value("${workspace.mail.from:}") String from,
                          @Value("${workspace.brevo.key:}") String key) {
        this.delivery = key.isBlank() ? null : new BrevoDelivery(key);
        this.db = db;
        this.mail = sender.getIfAvailable();
        this.from = from;
    }

    public boolean enabled() { return (delivery != null || mail != null) && !from.isBlank(); }

    private String hash(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    public void issue(String email, String purpose) {
        if (!enabled()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        db.update("DELETE FROM mail_challenges WHERE expires_at < now()");
        if (purpose.equals("reset") && !Boolean.TRUE.equals(db.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM users WHERE email=? AND verified)", Boolean.class, email))) return;
        byte[] bytes = new byte[16];
        random.nextBytes(bytes);
        String code = HexFormat.of().formatHex(bytes);
        int rows = db.update("""
            INSERT INTO mail_challenges VALUES (?,?,?,now()+interval '10 minutes')
            ON CONFLICT (address_hash,purpose) DO UPDATE SET digest=excluded.digest,expires_at=excluded.expires_at
            WHERE mail_challenges.expires_at < now()+interval '9 minutes'
            """, hash(email), purpose, hash(code));
        if (rows == 0) return;
        SimpleMailMessage msg = new SimpleMailMessage();
        msg.setFrom(from);
        msg.setTo(email);
        msg.setSubject("Knowledge Assistant " + (purpose.equals("reset") ? "password reset" : "email verification"));
        msg.setText("Your single-use code expires in ten minutes. Ignore this message if you did not request it.\n\n" + code);
        try {
            if (delivery != null) delivery.send(msg);
            else mail.send(msg);
        } catch (RuntimeException failure) {
            db.update("DELETE FROM mail_challenges WHERE digest=?", hash(code));
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        }
    }

    public void invalidateReset(String email) {
        db.update("DELETE FROM mail_challenges WHERE address_hash=? AND purpose='reset'", hash(email));
    }

    public void consume(String email, String purpose, String code) {
        if (!enabled() || code == null || db.update("""
            DELETE FROM mail_challenges WHERE address_hash=? AND purpose=? AND digest=? AND expires_at>now()
            """, hash(email), purpose, hash(code.strip())) != 1)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid or expired code");
    }
}
