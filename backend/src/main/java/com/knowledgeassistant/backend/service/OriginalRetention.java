package com.knowledgeassistant.backend.service;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Only small database-backed originals expire. Local disk files and fixtures are excluded. */
@Component
@EnableScheduling
@ConditionalOnProperty(name = "app.upload.database", havingValue = "true")
public class OriginalRetention {
    private final JdbcTemplate db;

    public OriginalRetention(JdbcTemplate db) {
        this.db = db;
    }

    @Scheduled(fixedDelayString = "${app.upload.sweep-ms:3600000}")
    public void removeExpired() {
        db.update("DELETE FROM workspace_usage WHERE period < now() - interval '2 days'");
        db.update("DELETE FROM mail_challenges WHERE expires_at <= now()");
        db.update("DELETE FROM refresh_tokens WHERE expiry_date <= now()");
        db.update("""
                DELETE FROM documents d USING document_originals o
                WHERE o.document_id = d.id AND
                    (d.created_at <= now() - interval '7 days' OR d.delete_after <= now())
                """);
    }
}
