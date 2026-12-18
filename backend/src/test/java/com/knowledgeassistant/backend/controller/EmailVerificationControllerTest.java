package com.knowledgeassistant.backend.controller;

import com.knowledgeassistant.backend.config.CustomUserDetails;
import com.knowledgeassistant.backend.service.MailChallenges;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class EmailVerificationControllerTest {
    private final JdbcTemplate db = mock(JdbcTemplate.class);
    private final MailChallenges mail = mock(MailChallenges.class);
    private final CustomUserDetails user = mock(CustomUserDetails.class);
    private final EmailVerificationController controller = new EmailVerificationController(db, mail);
    private final UUID id = UUID.randomUUID();
    private final String email = "existing@example.invalid";
    private final EmailVerificationController.Confirmation body =
            new EmailVerificationController.Confirmation("test-code");

    EmailVerificationControllerTest() {
        when(user.getId()).thenReturn(id);
        when(user.getUsername()).thenReturn(email);
    }

    @Test
    void legacyAccountMustProveOwnershipBeforeUpdate() {
        when(db.queryForObject(anyString(), eq(Boolean.class), eq(id))).thenReturn(false);
        assertFalse(controller.status(user).verified());
        controller.send(user);
        verify(mail).issue(email, "verify:" + id);
        when(db.update(anyString(), eq(id), eq(email))).thenReturn(1);
        controller.confirm(user, body);
        var order = inOrder(mail, db);
        order.verify(mail).consume(email, "verify:" + id, body.code());
        order.verify(db).update("UPDATE users SET verified=true WHERE id=? AND email=?", id, email);
    }

    @Test
    void invalidCodeCannotVerify() {
        doThrow(new ResponseStatusException(HttpStatus.BAD_REQUEST)).when(mail)
                .consume(email, "verify:" + id, body.code());
        assertThrows(ResponseStatusException.class, () -> controller.confirm(user, body));
        verifyNoInteractions(db);
    }
}
