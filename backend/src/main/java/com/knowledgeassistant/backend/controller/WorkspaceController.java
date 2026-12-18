package com.knowledgeassistant.backend.controller;

import com.knowledgeassistant.backend.config.CustomUserDetails;
import com.knowledgeassistant.backend.config.RequestMetrics;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

@RestController
@RequestMapping("/api/workspace")
public class WorkspaceController {
    private final JdbcTemplate db;
    private final RequestMetrics metrics;
    private final String operator;

    public WorkspaceController(JdbcTemplate db, RequestMetrics metrics,
                               @Value("${workspace.admin.id:}") String operator) {
        this.db = db;
        this.metrics = metrics;
        this.operator = operator;
    }

    @GetMapping(value="/documents/{id}/pdf", produces="application/pdf")
    public org.springframework.http.ResponseEntity<byte[]> pdf(@PathVariable UUID id,
            @AuthenticationPrincipal CustomUserDetails user) {
        byte[] bytes = db.query("""
                SELECT o.content FROM documents d JOIN document_originals o ON o.document_id=d.id
                WHERE d.id=? AND d.user_id=? AND d.upload_status='READY' AND lower(d.filename) LIKE '%.pdf'
                """, rs -> {
                    if (!rs.next()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
                    return rs.getBytes(1);
                }, id, user.getId());
        return org.springframework.http.ResponseEntity.ok().header("Cache-Control", "private, no-store")
                .header("Content-Disposition", "attachment; filename=source.pdf").body(bytes);
    }

    @PutMapping("/documents/{id}/retention")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void shorten(@PathVariable UUID id, @AuthenticationPrincipal CustomUserDetails user) {
        changed(db.update("""
                UPDATE documents d SET delete_after=least(delete_after, now()+interval '24 hours',
                    d.created_at+interval '7 days')
                FROM document_originals o WHERE o.document_id=d.id AND d.id=? AND d.user_id=?
                """, id, user.getId()));
    }

    public record Rename(@NotBlank @Size(max=120) String title) {}
    public record Folder(@NotNull @Size(max=60) String name) {}
    public record Rating(@NotNull Boolean helpful) {}

    private void changed(int count) {
        if (count != 1) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }

    @PutMapping("/sessions/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void rename(@PathVariable UUID id, @Valid @RequestBody Rename body,
                       @AuthenticationPrincipal CustomUserDetails user) {
        changed(db.update("UPDATE chat_sessions SET title=?, updated_at=now() WHERE id=? AND user_id=?",
                body.title().strip(), id, user.getId()));
    }

    @DeleteMapping("/sessions/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID id, @AuthenticationPrincipal CustomUserDetails user) {
        changed(db.update("DELETE FROM chat_sessions WHERE id=? AND user_id=?", id, user.getId()));
    }

    @PutMapping("/documents/{id}/collection")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void collection(@PathVariable UUID id, @Valid @RequestBody Folder folder,
                           @AuthenticationPrincipal CustomUserDetails user) {
        changed(db.update("UPDATE documents SET collection_name=? WHERE id=? AND user_id=?",
                folder.name().strip(), id, user.getId()));
    }

    @PutMapping("/answers/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void rate(@PathVariable UUID id, @Valid @RequestBody Rating body,
                     @AuthenticationPrincipal CustomUserDetails user) {
        changed(db.update("""
            UPDATE qa_pairs q SET helpful=? FROM chat_sessions s
            WHERE s.id=q.chat_session_id AND s.user_id=? AND q.id=?
            """, body.helpful(), user.getId(), id));
    }

    public record Selection(boolean selected) {}

    @PutMapping("/answers/{id}/bookmark")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void bookmark(@PathVariable UUID id, @RequestBody Selection body,
                         @AuthenticationPrincipal CustomUserDetails user) {
        changed(db.update("""
            UPDATE qa_pairs q SET bookmarked=? FROM chat_sessions s
            WHERE q.chat_session_id=s.id AND s.user_id=? AND q.id=?
            """, body.selected(), user.getId(), id));
    }

    @PutMapping("/sessions/{id}/pin")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void pin(@PathVariable UUID id, @RequestBody Selection body,
                    @AuthenticationPrincipal CustomUserDetails user) {
        changed(db.update("UPDATE chat_sessions SET pinned=? WHERE user_id=? AND id=?",
                body.selected(), user.getId(), id));
    }

    @GetMapping("/library")
    public Map<String,Object> library(@AuthenticationPrincipal CustomUserDetails user) {
        return Map.of("pins", db.queryForList("SELECT id FROM chat_sessions WHERE user_id=? AND pinned",
                UUID.class, user.getId()), "answers", db.queryForList("""
            SELECT q.id,q.chat_session_id AS session,q.question FROM qa_pairs q
            JOIN chat_sessions s ON q.chat_session_id=s.id
            WHERE s.user_id=? AND q.bookmarked ORDER BY q.created_at DESC
            """, user.getId()));
    }

    @GetMapping("/export")
    public Map<String,Object> export(@AuthenticationPrincipal CustomUserDetails user) {
        UUID id = user.getId();
        return Map.of("profile", db.queryForMap("SELECT email,display_name,created_at,verified FROM users WHERE id=?",id),
            "documents", db.queryForList("""
                SELECT id,filename,collection_name,upload_status,created_at,delete_after FROM documents WHERE user_id=?
                """,id),
            "sessions", db.queryForList("SELECT id,title,pinned,created_at FROM chat_sessions WHERE user_id=?",id),
            "answers", db.queryForList("""
                SELECT q.id,q.chat_session_id,q.created_at,q.question,q.answer,q.helpful,q.bookmarked,
                    q.context_chunks::text AS citations FROM qa_pairs q JOIN chat_sessions s ON s.id=q.chat_session_id
                WHERE s.user_id=? ORDER BY q.created_at
                """,id));
    }

    @GetMapping("/usage")
    public Map<String, Object> usage(@AuthenticationPrincipal CustomUserDetails user) {
        var data = db.queryForMap("""
            SELECT count(*) AS questions, count(*) FILTER (WHERE helpful) AS helpful
            FROM qa_pairs q JOIN chat_sessions s ON s.id=q.chat_session_id WHERE s.user_id=?
            """, user.getId());
        data.put("remaining", db.queryForMap("""
            SELECT greatest(0,40-coalesce(max(requests) FILTER (WHERE bucket='daily-question'),0)) AS questions,
                   greatest(0,20-coalesce(max(requests) FILTER (WHERE bucket='upload'),0)) AS uploads
            FROM workspace_usage WHERE period=date_trunc('day',now(),'UTC')
              AND bucket IN ('daily-question','upload')
            """));
        data.put("operator", user.getId().toString().equals(operator));
        data.put("today", db.queryForList("""
            SELECT split_part(bucket, ':', 1) AS action, requests FROM workspace_usage
            WHERE bucket IN (?, ?, ?) AND period=date_trunc('day',now(),'UTC')
            """, "ask:"+user.getId(), "file:"+user.getId(), "chat:"+user.getId()));
        return data;
    }

    @GetMapping("/operations")
    public Map<String, Object> operations(@AuthenticationPrincipal CustomUserDetails user) {
        if (!user.getId().toString().equals(operator)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        return Map.of("accounts", db.queryForObject(
                "SELECT count(*) FROM users WHERE email <> 'sample@example.invalid'", Long.class),
                "feedback", db.queryForMap("""
                    SELECT count(*) FILTER (WHERE helpful) AS positive,
                           count(*) FILTER (WHERE helpful=false) AS negative FROM qa_pairs
                    """), "requests", metrics.summary(), "daily", db.queryForList("""
            SELECT bucket, requests FROM workspace_usage
            WHERE bucket IN ('mail-day','registrations','daily-question','upload','session')
              AND period=date_trunc('day',now(),'UTC')
            """), "storage", db.queryForMap("""
            SELECT count(*) AS files, coalesce(sum(octet_length(content)),0) AS bytes,
                count(*) FILTER (WHERE upload_status='FAILED') AS failed,
                count(*) FILTER (WHERE upload_status IN ('PENDING','PROCESSING')
                    AND d.updated_at < now()-interval '10 minutes') AS stalled,
                count(*) FILTER (WHERE upload_status='READY') AS ready
            FROM document_originals o JOIN documents d ON o.document_id=d.id
            """));
    }
}
