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
        var service = new MailChallenges(mock(JdbcTemplate.class), mock(ObjectProvider.class), "", "");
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
        var service = new MailChallenges(db, provider, "noreply@example.invalid", "");
        service.issue("test@example.invalid", "register");
        var captured = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(sender).send(captured.capture());
        String code = captured.getValue().getText().split("\n\n")[1];
        assertTrue(code.matches("[a-f0-9]{32}"));
        assertThrows(ResponseStatusException.class, () -> service.consume("test@example.invalid", "register", code));
    }
    @Test
    void httpsMailRequiresAcceptanceAndKeepsTheKeyInTheHeader() {
        var builder = org.springframework.web.client.RestClient.builder();
        var server = org.springframework.test.web.client.MockRestServiceServer.bindTo(builder).build();
        var delivery = new BrevoDelivery("test-key", builder);
        var msg = new SimpleMailMessage();
        msg.setFrom("from@example.invalid");
        msg.setTo("to@example.invalid");
        msg.setSubject("Verify");
        msg.setText("sample-code");
        for (var status : java.util.List.of(org.springframework.http.HttpStatus.CREATED,
                                         org.springframework.http.HttpStatus.TOO_MANY_REQUESTS)) {
            server.expect(org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo(
                    "https://api.brevo.com/v3/smtp/email"))
                .andExpect(org.springframework.test.web.client.match.MockRestRequestMatchers.header("api-key","test-key"))
                .andExpect(org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath("$.textContent").value("sample-code"))
                .andRespond(org.springframework.test.web.client.response.MockRestResponseCreators.withStatus(status));
        }
        delivery.send(msg);
        assertThrows(IllegalStateException.class, () -> delivery.send(msg));
        server.verify();
    }
}
