package com.knowledgeassistant.backend.service;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class MailChallengesTest {
    @Test
    void disabledWithoutSender() {
        var service = new MailChallenges(mock(JdbcTemplate.class), mock(ObjectProvider.class), "");
        assertFalse(service.enabled());
        assertThrows(ResponseStatusException.class, () -> service.issue("test@example.invalid", "register"));
    }

    @Test
    void challengeUsesOpaqueCodeAndFailsClosedWhenNotConsumed() {
        var db = mock(JdbcTemplate.class);
        var sender = mock(JavaMailSender.class);
        ObjectProvider<JavaMailSender> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(sender);
        when(db.update(startsWith("INSERT"), anyString(), eq("register"), anyString())).thenReturn(1);
        var service = new MailChallenges(db, provider, "noreply@example.invalid");
        service.issue("test@example.invalid", "register");
        var captured = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(sender).send(captured.capture());
        String code = captured.getValue().getText().split("\n\n")[1];
        assertTrue(code.matches("[a-f0-9]{32}"));
        assertThrows(ResponseStatusException.class, () -> service.consume("test@example.invalid", "register", code));
    }
}
