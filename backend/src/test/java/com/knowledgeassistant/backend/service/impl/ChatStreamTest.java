package com.knowledgeassistant.backend.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.knowledgeassistant.backend.entity.ChatSession;
import com.knowledgeassistant.backend.entity.QaPair;
import com.knowledgeassistant.backend.repository.QaPairRepository;
import org.junit.jupiter.api.Test;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

class ChatStreamTest {
    private static final String SOURCES = "{\"type\":\"sources\",\"sources\":[]}";
    private static final String TOKEN = "{\"type\":\"token\",\"text\":\"answer\"}";
    private static final String DONE = "{\"type\":\"done\"}";
    private final QaPairRepository history = mock(QaPairRepository.class);
    private final ChatServiceImpl service = new ChatServiceImpl(null, history, null,
            new ObjectMapper(), "http://localhost", "test", 4);
    private final ChatSession session = mock(ChatSession.class);

    @Test
    void interruptedMalformedAndFailedStreamsNeverSave() {
        for (var events : List.of(List.of(SOURCES, TOKEN), List.of(SOURCES, TOKEN, "bad", DONE),
                List.of(TOKEN, DONE), List.of(SOURCES, DONE), List.of(SOURCES, SOURCES, TOKEN, DONE),
                List.of(SOURCES, TOKEN, "{\"type\":\"error\"}", DONE))) {
            assertThrows(IOException.class, () -> service.relay(events, new SseEmitter(), session, "q"));
        }
        verifyNoInteractions(history);
    }

    @Test
    void completedGuestAnswerDoesNotCreateHistory() throws IOException {
        var emitter = mock(SseEmitter.class);
        service.relay(List.of(SOURCES, TOKEN, DONE), emitter, null, "q");
        verify(emitter).complete();
        verifyNoInteractions(history);
    }

    @Test
    void authenticatedHistoryIsSavedOnceEvenIfDoneRepeats() throws IOException {
        service.relay(List.of(SOURCES, TOKEN, DONE, DONE), new SseEmitter(), session, "q");
        verify(history).save(any(QaPair.class));
    }
}
