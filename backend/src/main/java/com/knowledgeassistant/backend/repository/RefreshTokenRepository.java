package com.knowledgeassistant.backend.repository;

import com.knowledgeassistant.backend.entity.RefreshToken;
import com.knowledgeassistant.backend.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.Lock;
import java.util.Optional;
import java.util.UUID;

/** Persistence operations for refresh tokens. */
public interface RefreshTokenRepository extends JpaRepository<RefreshToken, UUID> {
    // A concurrent refresh waits for deletion before trying to rotate this row.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<RefreshToken> findByToken(String token);
    void deleteByUser(User user);
}
