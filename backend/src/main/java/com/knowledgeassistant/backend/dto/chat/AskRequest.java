package com.knowledgeassistant.backend.dto.chat;

import jakarta.validation.constraints.NotBlank;
import java.util.UUID;

/**
 * Request payload for asking a question in a chat session.
 *
 * @param question The user's question, must not be blank.
 */
public record AskRequest(@NotBlank(message = "Question must not be blank") @jakarta.validation.constraints.Size(max = 1500) String question,
        @jakarta.validation.constraints.Size(max = 2) java.util.List<@jakarta.validation.constraints.NotNull UUID> documentIds,
        boolean followUp) {
}
