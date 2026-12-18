package com.knowledgeassistant.backend.service;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.web.client.RestClient;

/** Fixed origin, no redirects or provider response bodies in logs. */
final class BrevoDelivery {
    private final RestClient client;
    private final String key;

    BrevoDelivery(String key) {
        this(key, builder());
    }

    private static RestClient.Builder builder() {
        var http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build();
        var factory = new JdkClientHttpRequestFactory(http);
        factory.setReadTimeout(Duration.ofSeconds(8));
        return RestClient.builder().requestFactory(factory);
    }

    BrevoDelivery(String key, RestClient.Builder builder) {
        this.key = key;
        this.client = builder.build();
    }

    void send(SimpleMailMessage message) {
        client.post().uri("https://api.brevo.com/v3/smtp/email")
            .header("api-key", key).contentType(MediaType.APPLICATION_JSON)
            .body(Map.of("sender", Map.of("email", message.getFrom()),
                    "to", List.of(Map.of("email", message.getTo()[0])),
                    "subject", message.getSubject(), "textContent", message.getText()))
            .exchange((request, response) -> {
                if (response.getStatusCode().value() != 201)
                    throw new IllegalStateException("Delivery not accepted");
                return null;
            });
    }
}
