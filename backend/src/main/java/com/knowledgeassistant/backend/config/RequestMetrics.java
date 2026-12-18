package com.knowledgeassistant.backend.config;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import java.util.*;

// Bounded in-process aggregate. Never record query text, identifiers or request paths.
@Component
public class RequestMetrics implements HandlerInterceptor, WebMvcConfigurer {
    private final long[] durations = new long[512];
    private long total, errors, throttled;

    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this).addPathPatterns("/api/**").excludePathPatterns("/api/health").order(-1);
    }
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (request.getAttribute("eka.start") == null) request.setAttribute("eka.start", System.nanoTime());
        return true;
    }
    public synchronized void afterCompletion(HttpServletRequest req, HttpServletResponse res, Object handler, Exception ex) {
        if (!(req.getAttribute("eka.start") instanceof Long start)) return;
        req.removeAttribute("eka.start");
        durations[(int)(total++ % durations.length)] = (System.nanoTime() - start) / 1_000_000;
        if (res.getStatus() >= 500 || ex != null) errors++;
        if (res.getStatus() == 429) throttled++;
    }
    public synchronized Map<String, Long> summary() {
        var sorted = Arrays.copyOf(durations, (int)Math.min(total, durations.length));
        Arrays.sort(sorted);
        return Map.of("total", total, "errors", errors, "throttled", throttled,
            "p50ms", total == 0 ? 0L : sorted[(sorted.length-1)/2],
            "p95ms", total == 0 ? 0L : sorted[(int)Math.ceil(sorted.length*.95)-1]);
    }
}
