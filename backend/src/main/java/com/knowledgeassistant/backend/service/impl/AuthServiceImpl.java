package com.knowledgeassistant.backend.service.impl;

import com.knowledgeassistant.backend.config.JwtService;
import com.knowledgeassistant.backend.dto.AuthResponse;
import com.knowledgeassistant.backend.dto.LoginRequest;
import com.knowledgeassistant.backend.dto.RefreshRequest;
import com.knowledgeassistant.backend.dto.RegisterRequest;
import com.knowledgeassistant.backend.entity.RefreshToken;
import com.knowledgeassistant.backend.entity.User;
import com.knowledgeassistant.backend.exception.InvalidTokenException;
import com.knowledgeassistant.backend.exception.UserAlreadyExistsException;
import com.knowledgeassistant.backend.repository.RefreshTokenRepository;
import com.knowledgeassistant.backend.repository.UserRepository;
import com.knowledgeassistant.backend.service.AuthService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;

/** Implementation of AuthService handling JWT generation, user persistence, and token rotation. */
@Service
public class AuthServiceImpl implements AuthService {

    private final com.knowledgeassistant.backend.service.MailChallenges mail;
    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuthenticationManager authenticationManager;

    @Value("${app.security.jwt.expiration-ms}")
    private long jwtExpirationMs;

    @Value("${app.security.jwt.refresh-expiration-ms}")
    private long jwtRefreshExpirationMs;

    public AuthServiceImpl(UserRepository userRepository, RefreshTokenRepository refreshTokenRepository,
                           PasswordEncoder passwordEncoder, JwtService jwtService,
                           AuthenticationManager authenticationManager, com.knowledgeassistant.backend.service.MailChallenges mail) {
        this.mail = mail;
        this.userRepository = userRepository;
        this.refreshTokenRepository = refreshTokenRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.authenticationManager = authenticationManager;
    }

    @Override
    @Transactional
    public AuthResponse register(RegisterRequest request) {
        if (userRepository.existsByEmail(request.email())) {
            throw new UserAlreadyExistsException("Email is already registered");
        }

        if (mail.enabled()) mail.consume(request.email(), "register", request.code());
        User user = User.builder()
                .verified(mail.enabled())
                .email(request.email())
                .passwordHash(passwordEncoder.encode(request.password()))
                .displayName(request.fullName())
                .build();
        userRepository.save(user);

        return buildAuthResponse(user);
    }

    @Override
    @Transactional
    public AuthResponse login(LoginRequest request) {
        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(request.email(), request.password())
        );

        User user = userRepository.findByEmail(request.email()).orElseThrow();
        refreshTokenRepository.deleteByUser(user); // Invalidates previous refresh tokens
        return buildAuthResponse(user);
    }

    @Override
    @Transactional(noRollbackFor = InvalidTokenException.class)
    public AuthResponse refresh(RefreshRequest request) {
        RefreshToken oldToken = refreshTokenRepository.findByToken(digest(request.refreshToken()))
                .orElseThrow(() -> new InvalidTokenException("Invalid refresh token"));
        refreshTokenRepository.delete(oldToken);
        if (oldToken.getSessionEpoch() != oldToken.getUser().getSessionEpoch()
                || !oldToken.getExpiryDate().isAfter(Instant.now())) {
            throw new InvalidTokenException("Invalid refresh token");
        }
        return buildAuthResponse(oldToken.getUser());
    }

    @Override
    @Transactional
    public void logout(RefreshRequest request) {
        refreshTokenRepository.findByToken(digest(request.refreshToken()))
                .ifPresent(refreshTokenRepository::delete);
    }

    private static final SecureRandom RANDOM = new SecureRandom();

    private static String digest(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private AuthResponse buildAuthResponse(User user) {
        String accessToken = jwtService.generateToken(user.getEmail(), user.getId().toString(), user.getSessionEpoch());
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String refreshTokenString = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        
        RefreshToken refreshToken = RefreshToken.builder()
                .user(user)
                .sessionEpoch(user.getSessionEpoch())
                .token(digest(refreshTokenString))
                .expiryDate(Instant.now().plusMillis(jwtRefreshExpirationMs))
                .build();
        refreshTokenRepository.save(refreshToken);

        return new AuthResponse(accessToken, refreshTokenString, "Bearer", jwtExpirationMs);
    }
}
