package com.knowledgeassistant.backend.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.lang.NonNull;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.security.web.context.RequestAttributeSecurityContextRepository;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Intercepts incoming requests to validate JWT and set the SecurityContext. */
@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(JwtAuthenticationFilter.class);

    private final RequestAttributeSecurityContextRepository requestContext =
            new RequestAttributeSecurityContextRepository();
    private final JwtService jwtService;
    private final UserDetailsService userDetailsService;

    public JwtAuthenticationFilter(JwtService jwtService, UserDetailsService userDetailsService) {
        this.jwtService = jwtService;
        this.userDetailsService = userDetailsService;
    }

    @Override
    protected void doFilterInternal(
            @NonNull HttpServletRequest request,
            @NonNull HttpServletResponse response,
            @NonNull FilterChain filterChain
    ) throws ServletException, IOException {
        final String authHeader = request.getHeader("Authorization");
        final String jwt;
        final String userEmail;

        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            filterChain.doFilter(request, response);
            return;
        }

        jwt = authHeader.substring(7);
        try {
            userEmail = jwtService.extractUsername(jwt);
            if (userEmail != null && SecurityContextHolder.getContext().getAuthentication() == null) {
                UserDetails userDetails = this.userDetailsService.loadUserByUsername(userEmail);
                if (userDetails instanceof CustomUserDetails owner
                        && owner.getId().toString().equals(jwtService.extractClaim(jwt, c -> c.get("userId", String.class)))
                        && owner.getSessionEpoch() == jwtService.extractClaim(jwt,
                            c -> c.get("epoch", Integer.class) == null ? 0 : c.get("epoch", Integer.class))
                        && jwtService.isTokenValid(jwt, userDetails.getUsername())) {
                    UsernamePasswordAuthenticationToken authToken = new UsernamePasswordAuthenticationToken(
                            userDetails,
                            null,
                            userDetails.getAuthorities()
                    );
                    authToken.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                    // Keep the authenticated principal for the SSE async redispatch
                    // on this request only. Never persist the JWT in an HTTP session.
                    var context = SecurityContextHolder.createEmptyContext();
                    context.setAuthentication(authToken);
                    requestContext.saveContext(context, request, response);
                    SecurityContextHolder.setContext(context);
                }
            }
        } catch (Exception e) {
            // Log the exception but do not throw, allow the entry point to handle unauthenticated requests
            log.warn("JWT authentication failed (invalid or expired token): {}", e.getClass().getSimpleName());
        }
        filterChain.doFilter(request, response);
    }
}
