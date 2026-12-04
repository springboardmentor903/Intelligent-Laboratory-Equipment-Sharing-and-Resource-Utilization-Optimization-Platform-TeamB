package com.campus.lab_resource_platform.notification.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.HttpServerErrorException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Sends transactional emails via the official EmailJS REST API using Spring RestClient.
 * Distinguishes between EmailJS API acceptance ("OK") and confirmed inbox delivery,
 * and ensures private credentials are never logged or exposed.
 */
@Service
public class EmailJsService {

    private static final Logger log = LoggerFactory.getLogger(EmailJsService.class);
    private static final String DEFAULT_API_URL = "https://api.emailjs.com/api/v1.0/email/send";
    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

    private final RestClient restClient;
    private final String apiUrl;
    private final String serviceId;
    private final String templateId;
    private final String publicKey;
    private final String privateKey;

    @Autowired
    public EmailJsService(
            @Value("${app.emailjs.api-url:" + DEFAULT_API_URL + "}") String apiUrl,
            @Value("${app.emailjs.service-id:}") String serviceId,
            @Value("${app.emailjs.template-id:}") String templateId,
            @Value("${app.emailjs.public-key:}") String publicKey,
            @Value("${app.emailjs.private-key:}") String privateKey,
            @Value("${app.emailjs.connect-timeout-ms:5000}") int connectTimeoutMs,
            @Value("${app.emailjs.read-timeout-ms:10000}") int readTimeoutMs) {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofMillis(Math.max(1000, connectTimeoutMs)));
        requestFactory.setReadTimeout(Duration.ofMillis(Math.max(1000, readTimeoutMs)));

        this.restClient = RestClient.builder()
                .requestFactory(requestFactory)
                .build();
        this.apiUrl = StringUtils.hasText(apiUrl) ? apiUrl.trim() : DEFAULT_API_URL;
        this.serviceId = serviceId != null ? serviceId.trim() : "";
        this.templateId = templateId != null ? templateId.trim() : "";
        this.publicKey = publicKey != null ? publicKey.trim() : "";
        this.privateKey = privateKey != null ? privateKey.trim() : "";
    }

    EmailJsService(
            RestClient restClient,
            String apiUrl,
            String serviceId,
            String templateId,
            String publicKey,
            String privateKey) {
        this.restClient = restClient;
        this.apiUrl = StringUtils.hasText(apiUrl) ? apiUrl.trim() : DEFAULT_API_URL;
        this.serviceId = serviceId != null ? serviceId.trim() : "";
        this.templateId = templateId != null ? templateId.trim() : "";
        this.publicKey = publicKey != null ? publicKey.trim() : "";
        this.privateKey = privateKey != null ? privateKey.trim() : "";
    }

    public boolean isConfigured() {
        return StringUtils.hasText(serviceId)
                && StringUtils.hasText(templateId)
                && StringUtils.hasText(publicKey);
    }

    public boolean isValidRecipientEmail(String email) {
        return StringUtils.hasText(email) && EMAIL_PATTERN.matcher(email.trim()).matches();
    }

    /**
     * Dispatches an EmailJS send request. Returns an {@link EmailSendResult} describing
     * whether EmailJS accepted the request (note: API 2xx acceptance indicates queueing by
     * EmailJS rather than confirmed end-user inbox delivery).
     */
    public EmailSendResult send(String recipientEmail, Map<String, Object> templateParams) {
        if (!isValidRecipientEmail(recipientEmail)) {
            return EmailSendResult.rejected("Invalid or missing recipient email address.", false);
        }

        if (!isConfigured()) {
            return EmailSendResult.rejected(
                    "EmailJS configuration is incomplete (EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, EMAILJS_PUBLIC_KEY).",
                    false);
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("service_id", serviceId);
        payload.put("template_id", templateId);
        payload.put("user_id", publicKey);
        if (StringUtils.hasText(privateKey)) {
            payload.put("accessToken", privateKey);
        }
        payload.put("template_params", templateParams != null ? templateParams : Map.of());

        try {
            ResponseEntity<String> response = restClient.post()
                    .uri(apiUrl)
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.TEXT_PLAIN, MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .toEntity(String.class);

            if (!response.getStatusCode().is2xxSuccessful()) {
                return EmailSendResult.rejected(
                        "EmailJS returned unexpected status " + response.getStatusCode().value(),
                        response.getStatusCode().is5xxServerError());
            }

            String responseBody = response.getBody();
            if (StringUtils.hasText(responseBody)
                    && !"OK".equalsIgnoreCase(responseBody.trim())
                    && responseBody.toLowerCase().contains("error")) {
                return EmailSendResult.rejected("EmailJS rejected payload: " + sanitizeError(responseBody), false);
            }

            return EmailSendResult.accepted(
                    "Accepted by EmailJS API (HTTP " + response.getStatusCode().value() + "; delivery handled asynchronously by provider).");

        } catch (HttpClientErrorException ex) {
            int status = ex.getStatusCode().value();
            if (status == 401 || status == 403) {
                log.warn("EmailJS authentication/authorization failed (HTTP {}). Verify EMAILJS_PUBLIC_KEY and EMAILJS_PRIVATE_KEY.", status);
                return EmailSendResult.rejected("EmailJS authentication failed (HTTP " + status + ").", false);
            }
            if (status == 429) {
                log.warn("EmailJS API rate limit reached (HTTP 429). Avoiding immediate retries.");
                return EmailSendResult.rejected("EmailJS rate limit exceeded (HTTP 429).", false);
            }
            log.warn("EmailJS rejected request with client error HTTP {}: {}", status, sanitizeError(ex.getResponseBodyAsString()));
            return EmailSendResult.rejected("EmailJS client error (HTTP " + status + ").", false);

        } catch (HttpServerErrorException ex) {
            int status = ex.getStatusCode().value();
            log.warn("EmailJS server error HTTP {} while dispatching email.", status);
            return EmailSendResult.rejected("EmailJS upstream server error (HTTP " + status + ").", true);

        } catch (ResourceAccessException ex) {
            log.warn("EmailJS network/timeout error: {}", sanitizeError(ex.getMessage()));
            return EmailSendResult.rejected("EmailJS network or timeout error: " + sanitizeError(ex.getMessage()), true);

        } catch (Exception ex) {
            log.warn("Unexpected error calling EmailJS API: {}", sanitizeError(ex.getMessage()));
            return EmailSendResult.rejected("Unexpected EmailJS dispatch error.", false);
        }
    }

    private String sanitizeError(String raw) {
        if (!StringUtils.hasText(raw)) {
            return "unknown error";
        }
        String sanitized = raw.replaceAll("[\\r\\n]+", " ").trim();
        if (StringUtils.hasText(privateKey)) {
            sanitized = sanitized.replace(privateKey, "***");
        }
        if (StringUtils.hasText(publicKey)) {
            sanitized = sanitized.replace(publicKey, "***");
        }
        return sanitized.length() > 300 ? sanitized.substring(0, 300) + "..." : sanitized;
    }

    public record EmailSendResult(boolean accepted, boolean retryable, String detail) {
        public static EmailSendResult accepted(String detail) {
            return new EmailSendResult(true, false, detail);
        }

        public static EmailSendResult rejected(String detail, boolean retryable) {
            return new EmailSendResult(false, retryable, detail);
        }
    }
}
