package com.knowledgeassistant.backend.config;

import com.knowledgeassistant.backend.controller.AuthController;
import com.knowledgeassistant.backend.controller.ChatController;
import com.knowledgeassistant.backend.controller.ChatSessionController;
import com.knowledgeassistant.backend.controller.DocumentController;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;

/** Extra limits for the hosted pilot. Spring Security still checks every private request. */
@Configuration
@ConditionalOnProperty(name = "demo.enabled", havingValue = "true")
public class WorkspacePolicy implements WebMvcConfigurer, HandlerInterceptor {
    private final JdbcTemplate db;
    private final String inviteHash;

    public WorkspacePolicy(JdbcTemplate db, @Value("${workspace.invite.hash:}") String inviteHash) {
        this.db = db;
        this.inviteHash = inviteHash;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this).addPathPatterns("/api/**")
                .excludePathPatterns("/api/demo", "/api/demo/**", "/api/health");
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler)
            throws Exception {
        if (!inviteHash.matches("[a-f0-9]{64}")) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if (!(handler instanceof HandlerMethod method) || !"POST".equals(request.getMethod())) return true;
        if (method.getBeanType() == AuthController.class) {
            if (!"logout".equals(method.getMethod().getName())) reserve("auth", "minute", 15);
        } else if (method.getBeanType() == ChatController.class) {
            reserve("question", "minute", 4);
            reserve("daily-question", "day", 40);
        } else if (method.getBeanType() == DocumentController.class) {
            reserve("upload", "day", 20);
        } else if (method.getBeanType() == ChatSessionController.class) {
            reserve("session", "day", 50);
        }
        return true;
    }

    public void checkInvitation(String code, boolean consent) {
        try {
            if (code == null || !MessageDigest.isEqual(HexFormat.of().parseHex(inviteHash),
                    MessageDigest.getInstance("SHA-256").digest(code.getBytes(StandardCharsets.UTF_8)))) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Valid invitation required");
            }
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
        if (!consent) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cloud processing consent required");
        reserve("signup", "day", 10);
    }

    private void reserve(String bucket, String unit, int limit) {
        int reserved = db.update("""
                INSERT INTO workspace_usage(bucket, period, requests)
                VALUES (?, date_trunc(?, now(), 'UTC'), 1)
                ON CONFLICT (bucket, period) DO UPDATE SET requests=workspace_usage.requests+1
                WHERE workspace_usage.requests < ?
                """, bucket, unit, limit);
        if (reserved == 0) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                "Shared beta limit reached. Please try again later.");
    }
}
