package com.knowledgeassistant.backend.controller;

import com.knowledgeassistant.backend.service.ChatService;
import com.knowledgeassistant.backend.service.RagIntegrationService;
import jakarta.servlet.http.HttpSession;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;

/** Public questions can only query the fixed sample owner. */
@RestController
@RequestMapping("/api/demo")
@ConditionalOnProperty(name = "demo.enabled", havingValue = "true")
public class DemoController {
    private static final UUID OWNER = UUID.fromString("80a4045b-4616-469e-8b8c-bdfc59b39724");
    private static final List<String> QUESTIONS = List.of(
            "How many days of paid leave do employees receive each year?",
            "How much can employees claim for meals each day?",
            "Who approves international travel?",
            "What is the capital of France?");
    private static final List<String> POLICIES = List.of(
            "Northwind Studio employees receive 24 days of paid leave each year.",
            "Employees can claim up to 800 rupees for meals each day.",
            "The finance director approves international travel.");
    private static final List<String> TITLES = List.of("Paid leave", "Meals", "Travel approval");
    private final JdbcTemplate db;
    private final ChatService chat;
    private final RagIntegrationService rag;
    private final Path root;
    private final String model;

    public DemoController(JdbcTemplate db, ChatService chat, RagIntegrationService rag,
                          @Value("${app.upload.root-path}") String root,
                          @Value("${demo.embedding-model}") String model) {
        this.db = db;
        this.chat = chat;
        this.rag = rag;
        this.root = Path.of(root);
        this.model = model;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void prepare() throws IOException {
        // The account has no usable password and is never logged into by a visitor.
        db.update("""
                INSERT INTO users(id,email,password_hash) VALUES (?, 'sample@example.invalid', '!')
                ON CONFLICT (id) DO NOTHING
                """, OWNER);
        for (int i = 0; i < POLICIES.size(); i++) {
            if (!indexed(i)) index(i);
        }
    }

    private void index(int i) throws IOException {
        String file = OWNER + "/policy-" + i + ".txt";
        Files.createDirectories(root.resolve(OWNER.toString()));
        Files.writeString(root.resolve(file), POLICIES.get(i));
        UUID attempt = UUID.randomUUID();
        UUID doc = db.queryForObject("""
                INSERT INTO documents(user_id, filename, storage_path, attempt_id, content_hash)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (user_id,content_hash) DO UPDATE SET
                    attempt_id=excluded.attempt_id, upload_status='PENDING', updated_at=now(),
                    failure_reason=NULL
                RETURNING id
                """, UUID.class, OWNER, TITLES.get(i) + ".txt", file, attempt, "policy-" + i);
        rag.triggerProcessing(doc, OWNER, file, attempt);
    }

    private boolean ready() {
        for (int i = 0; i < POLICIES.size(); i++) {
            if (!indexed(i)) return false;
        }
        return true;
    }

    private boolean indexed(int i) {
        return Boolean.TRUE.equals(db.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM documents d JOIN document_chunks c ON c.document_id=d.id
                    WHERE d.user_id=? AND d.content_hash=? AND c.content=? AND d.upload_status='READY'
                    AND c.embedding_model=?)
                """, Boolean.class, OWNER, "policy-" + i, POLICIES.get(i), model));
    }

    @Value("${workspace.invite.hash:}")
    private String inviteHash = "";

    private static final int SESSION_LIMIT = 3;

    public record Library(List<String> questions, String policy, boolean ready,
                          List<String> titles, int remaining, boolean workspace) {}

    @GetMapping
    public Library library(@SessionAttribute(name = "asked", required = false) Integer asked) {
        return new Library(QUESTIONS, String.join("\n", POLICIES), ready(), TITLES,
                Math.max(0, SESSION_LIMIT - (asked == null ? 0 : asked)), inviteHash.matches("[a-f0-9]{64}"));
    }

    @PostMapping(value="/ask/{index}", produces=MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter ask(@PathVariable int index, HttpSession session) {
        if (index < 0 || index >= QUESTIONS.size()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return reserveAndAsk(QUESTIONS.get(index), session);
    }

    public record SampleQuestion(String question, boolean consent) {}

    @PostMapping(value="/ask", consumes=MediaType.APPLICATION_JSON_VALUE,
            produces=MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter askCustom(@RequestBody SampleQuestion request, HttpSession session) {
        String text = request.question();
        if (!request.consent() || text == null || text.isBlank() || text.length() > 180
                || text.strip().length() < 3 || text.chars().anyMatch(Character::isISOControl)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid sample question or missing consent");
        }
        return reserveAndAsk(text.strip(), session);
    }

    private synchronized SseEmitter reserveAndAsk(String question, HttpSession session) {
        if (!ready()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        Integer used = (Integer) session.getAttribute("asked");
        if (used == null) used = 0;
        if (used >= SESSION_LIMIT) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        // Reserve before dispatch. Even interrupted requests can cost provider quota.
        int reserved = db.update("""
                INSERT INTO demo_usage(day_utc,requests) VALUES ((now() AT TIME ZONE 'UTC')::date,1)
                ON CONFLICT (day_utc) DO UPDATE SET requests=demo_usage.requests+1
                WHERE demo_usage.requests < 80
                """);
        if (reserved == 0) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        session.setAttribute("asked", used + 1);
        return chat.streamSample(OWNER, question);
    }
}
