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

/** Extra limits for the hosted pilot. Spring Security still checks every private request. */
@Configuration
@ConditionalOnProperty(name = "demo.enabled", havingValue = "true")
public class WorkspacePolicy implements WebMvcConfigurer, HandlerInterceptor {
    private final JdbcTemplate db;
    private final boolean enabled;
    private final org.springframework.transaction.support.TransactionTemplate transaction;

    public WorkspacePolicy(JdbcTemplate db, org.springframework.transaction.PlatformTransactionManager manager, @Value("${app.upload.database:false}") boolean enabled) {
        this.db = db;
        this.transaction = new org.springframework.transaction.support.TransactionTemplate(manager);
        this.enabled = enabled;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this).addPathPatterns("/api/**")
                .excludePathPatterns("/api/demo", "/api/demo/**", "/api/health");
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler)
            throws Exception {
        if (!enabled) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if (!(handler instanceof HandlerMethod method) || !"POST".equals(request.getMethod())) return true;
        // SSE completion re-dispatches the same POST. Reserve once on initial dispatch.
        if (request.getDispatcherType() != jakarta.servlet.DispatcherType.REQUEST) return true;
        var auth = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        var id = auth != null && auth.getPrincipal() instanceof CustomUserDetails user ? user.getId() : null;
        transaction.executeWithoutResult(status -> reserveRequest(method, id));
        return true;
    }

    private void reserveRequest(HandlerMethod method, java.util.UUID id) {
        if (com.knowledgeassistant.backend.controller.MailController.class.isAssignableFrom(method.getBeanType())
                || com.knowledgeassistant.backend.controller.EmailVerificationController.class.isAssignableFrom(method.getBeanType())) {
            reserve("mail-minute", "minute", 4);
            reserve("mail-day", "day", 30);
        } else if (com.knowledgeassistant.backend.controller.SecurityCenterController.class.isAssignableFrom(method.getBeanType())) {
            reserve("key:" + id, "minute", 4);
        } else if (AuthController.class.isAssignableFrom(method.getBeanType())) {
            if (!"logout".equals(method.getMethod().getName())) reserve("auth", "minute", 15);
        } else if (method.getBeanType() == ChatController.class) {
            reserve("ask:" + id, "day", 12);
            reserve("question", "minute", 4);
            reserve("daily-question", "day", 40);
        } else if (method.getBeanType() == DocumentController.class) {
            reserve("file:" + id, "day", 6);
            reserve("upload", "day", 20);
        } else if (method.getBeanType() == ChatSessionController.class) {
            reserve("chat:" + id, "day", 12);
            reserve("session", "day", 50);
        }
    }

    public void checkRegistration(boolean consent) {
        if (!consent) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cloud processing consent required");
        // The old signup bucket counted attempts. Seed once from accounts that
        // still exist today. Subsequent deletions never refund a registration.
        db.update("""
                INSERT INTO workspace_usage(bucket, period, requests)
                SELECT 'registrations', date_trunc('day', now(), 'UTC'), count(*)::integer
                FROM users WHERE created_at >= date_trunc('day', now(), 'UTC')
                  AND email <> 'sample@example.invalid'
                ON CONFLICT (bucket, period) DO NOTHING
                """);
        // Joins the registration transaction. An invalid code or duplicate
        // rolls back this slot while the per-minute auth limit still applies.
        reserve("registrations", "day", 10);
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
