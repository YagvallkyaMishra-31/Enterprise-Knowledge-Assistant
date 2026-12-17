package com.knowledgeassistant.backend.controller;

import com.knowledgeassistant.backend.service.ChatService;
import com.knowledgeassistant.backend.service.RagIntegrationService;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.ArrayList;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class DemoControllerTest {
    private final JdbcTemplate db = mock(JdbcTemplate.class);
    private final ChatService chat = mock(ChatService.class);
    private final DemoController controller = new DemoController(db, chat,
            mock(RagIntegrationService.class), "unused", "test-model");

    private void indexed(boolean ready) {
        when(db.queryForObject(anyString(), eq(Boolean.class), any(UUID.class),
                anyString(), anyString(), eq("test-model"))).thenReturn(ready);
    }

    private int ask(int id, MockHttpSession session) {
        try {
            assertNotNull(controller.ask(id, session));
            return 200;
        } catch (ResponseStatusException e) {
            return e.getStatusCode().value();
        }
    }

    @Test
    void libraryReportsRemainingQuestionsAndOrderedTitles() {
        indexed(true);
        assertEquals(3, controller.library(null).remaining());
        assertEquals(1, controller.library(2).remaining());
        assertEquals(0, controller.library(3).remaining());
        assertEquals("Travel approval", controller.library(null).titles().get(2));
    }

    @Test
    void invalidCustomQuestionsNeverSpendQuota() {
        var session = new MockHttpSession();
        for (String value : new String[]{null, "  ", "ab", "a".repeat(181), "hello\nworld"}) {
            var request = new DemoController.SampleQuestion(value, true);
            var error = assertThrows(ResponseStatusException.class, () -> controller.askCustom(request, session));
            assertEquals(400, error.getStatusCode().value());
        }
        var denied = new DemoController.SampleQuestion("How much leave?", false);
        assertThrows(ResponseStatusException.class, () -> controller.askCustom(denied, session));
        verifyNoInteractions(db, chat);
    }

    @Test
    void customAndPresetQuestionsShareSessionAndOwner() {
        indexed(true);
        when(db.update(contains("demo_usage"))).thenReturn(1);
        when(chat.streamSample(any(), anyString())).thenAnswer(invocation -> new SseEmitter());
        var session = new MockHttpSession();
        var request = new DemoController.SampleQuestion("  Who approves travel?  ", true);
        controller.askCustom(request, session);
        verify(chat).streamSample(UUID.fromString("80a4045b-4616-469e-8b8c-bdfc59b39724"),
                "Who approves travel?");
        assertEquals(200, ask(0, session));
        assertEquals(200, ask(1, session));
        var error = assertThrows(ResponseStatusException.class, () -> controller.askCustom(request, session));
        assertEquals(429, error.getStatusCode().value());
        verify(db, times(3)).update(contains("demo_usage"));
    }

    @Test
    void invalidQuestionsNeverTouchStorageOrInference() {
        var session = new MockHttpSession();
        assertEquals(404, ask(-1, session));
        assertEquals(404, ask(4, session));
        verifyNoInteractions(db, chat);
    }

    @Test
    void missingIndexDoesNotSpendQuota() {
        indexed(false);
        var session = new MockHttpSession();
        assertEquals(503, ask(0, session));
        assertNull(session.getAttribute("asked"));
        verify(db, never()).update(anyString());
        verifyNoInteractions(chat);
    }

    @Test
    void exhaustedDailyBudgetRejectsFreshSessions() {
        indexed(true);
        when(db.update(contains("demo_usage"))).thenReturn(0);
        var session = new MockHttpSession();
        assertEquals(429, ask(0, session));
        assertNull(session.getAttribute("asked"));
        verifyNoInteractions(chat);
    }

    @Test
    void competingRequestsShareThreeSlotsAndOtherSessionsAreIndependent() throws Exception {
        indexed(true);
        when(db.update(contains("demo_usage"))).thenReturn(1);
        when(chat.streamSample(any(), anyString())).thenAnswer(invocation -> new SseEmitter());
        var session = new MockHttpSession();
        var start = new CountDownLatch(1);
        var results = new ArrayList<Future<Integer>>();
        try (var pool = Executors.newFixedThreadPool(8)) {
            for (int i = 0; i < 8; i++) {
                results.add(pool.submit(() -> {
                    start.await();
                    return ask(0, session);
                }));
            }
            start.countDown();
            int accepted = 0;
            for (var result : results) {
                int status = result.get(5, TimeUnit.SECONDS);
                if (status == 200) accepted++;
                else assertEquals(429, status);
            }
            assertEquals(3, accepted);
        }
        assertEquals(200, ask(2, new MockHttpSession()));
        verify(db, times(4)).update(contains("demo_usage"));
        verify(chat, times(4)).streamSample(any(), anyString());
    }
}
