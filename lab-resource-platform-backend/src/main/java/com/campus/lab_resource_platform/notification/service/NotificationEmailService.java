
package com.campus.lab_resource_platform.notification.service;

import com.campus.lab_resource_platform.notification.entity.Notification;
import com.campus.lab_resource_platform.notification.entity.NotificationDelivery;
import com.campus.lab_resource_platform.notification.entity.NotificationDeliveryStatus;
import com.campus.lab_resource_platform.notification.repository.NotificationDeliveryRepository;

import jakarta.mail.MessagingException;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.util.HtmlUtils;

import java.io.UnsupportedEncodingException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;

@Service
public class NotificationEmailService {

    private static final Logger log = LoggerFactory.getLogger(NotificationEmailService.class);
    private static final int MAX_ATTEMPTS = 3;

    private final JavaMailSender mailSender;
    private final NotificationDeliveryRepository deliveryRepository;

    @Value("${app.mail.from:}")
    private String configuredFromEmail;

    @Value("${spring.mail.username:}")
    private String smtpUsername;

    @Value("${app.mail.from-name:Lab Resource Platform}")
    private String fromName;

    @Value("${app.frontend.base-url:http://localhost:5173}")
    private String frontendBaseUrl;

    public NotificationEmailService(
            JavaMailSender mailSender,
            NotificationDeliveryRepository deliveryRepository) {
        this.mailSender = mailSender;
        this.deliveryRepository = deliveryRepository;
    }

    @Transactional
    public void sendEmail(NotificationDelivery delivery) {

        if (delivery.getStatus() != NotificationDeliveryStatus.PENDING
                && delivery.getStatus() != NotificationDeliveryStatus.FAILED) {
            return;
        }

        if (delivery.getAttemptCount() >= MAX_ATTEMPTS) {
            return;
        }

        Notification notification = delivery.getNotification();
        String recipientEmail = notification != null && notification.getRecipient() != null
                ? notification.getRecipient().getEmail()
                : null;

        if (!StringUtils.hasText(recipientEmail)) {
            delivery.setStatus(NotificationDeliveryStatus.SKIPPED);
            delivery.setLastError("Recipient email address is missing.");
            delivery.setNextRetryAt(null);
            deliveryRepository.save(delivery);
            return;
        }

        String senderEmail = resolveSenderEmail();
        delivery.setAttemptCount(delivery.getAttemptCount() + 1);
        delivery.setLastAttemptAt(Instant.now());

        if (!StringUtils.hasText(senderEmail)) {
            markFailed(delivery, "Sender email address (app.mail.from / MAIL_FROM) is not configured.");
            log.warn("Cannot send email notification ID {} to {}: sender email is not configured.",
                    notification.getId(), recipientEmail);
            deliveryRepository.save(delivery);
            return;
        }

        try {
            MimeMessage mimeMessage = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(
                    mimeMessage, true, StandardCharsets.UTF_8.name());

            helper.setTo(recipientEmail.trim());
            if (StringUtils.hasText(fromName)) {
                helper.setFrom(new InternetAddress(senderEmail, fromName.trim(), StandardCharsets.UTF_8.name()));
            } else {
                helper.setFrom(senderEmail);
            }

            String subject = StringUtils.hasText(notification.getTitle())
                    ? notification.getTitle()
                    : "Lab Resource Platform Notification";
            helper.setSubject(subject);

            String actionUrl = buildActionUrl(notification);
            String plainBody = buildPlainTextBody(notification, actionUrl);
            String htmlBody = buildHtmlBody(notification, subject, actionUrl);
            helper.setText(plainBody, htmlBody);

            mailSender.send(mimeMessage);

            delivery.setStatus(NotificationDeliveryStatus.SENT);
            delivery.setSentAt(Instant.now());
            delivery.setNextRetryAt(null);
            delivery.setLastError(null);
            log.info("Email notification sent via SMTP from {} to {} (notification ID {}, subject: '{}')",
                    senderEmail, recipientEmail, notification.getId(), subject);

        } catch (MailException | MessagingException | UnsupportedEncodingException exception) {
            markFailed(delivery, exception.getMessage());
            log.warn("Failed to send email notification to {} (notification ID {}): {}",
                    recipientEmail, notification.getId(), exception.getMessage());
        }

        deliveryRepository.save(delivery);
    }

    private String resolveSenderEmail() {
        if (StringUtils.hasText(configuredFromEmail)) {
            return configuredFromEmail.trim();
        }
        if (StringUtils.hasText(smtpUsername)) {
            return smtpUsername.trim();
        }
        return null;
    }

    private void markFailed(NotificationDelivery delivery, String errorMessage) {
        delivery.setStatus(NotificationDeliveryStatus.FAILED);
        delivery.setLastError(errorMessage);
        if (delivery.getAttemptCount() < MAX_ATTEMPTS) {
            delivery.setNextRetryAt(Instant.now().plusSeconds(300));
        } else {
            delivery.setNextRetryAt(null);
        }
    }

    private String buildActionUrl(Notification notification) {
        String base = StringUtils.hasText(frontendBaseUrl)
                ? frontendBaseUrl.replaceAll("/+$", "")
                : "http://localhost:5173";
        String refType = notification.getReferenceType() != null
                ? notification.getReferenceType().trim().toUpperCase()
                : "";

        String path = switch (refType) {
            case "ACCESS_REQUEST", "SHARING_AGREEMENT" -> "/dashboard/sharing/agreements";
            case "INVOICE" -> "/dashboard/billing/invoices";
            case "MAINTENANCE", "WORK_ORDER" -> "/dashboard/maintenance";
            case "CALIBRATION" -> "/dashboard/calibration";
            default -> "/dashboard/notifications";
        };
        return base + path;
    }

    private String buildPlainTextBody(Notification notification, String actionUrl) {
        String recipientName = notification.getRecipient() != null
                && StringUtils.hasText(notification.getRecipient().getFullName())
                ? notification.getRecipient().getFullName()
                : "User";

        StringBuilder sb = new StringBuilder();
        sb.append("Hello ").append(recipientName).append(",\n\n");
        if (StringUtils.hasText(notification.getMessage())) {
            sb.append(notification.getMessage()).append("\n\n");
        }
        sb.append("View in Lab Resource Platform: ").append(actionUrl).append("\n\n");
        sb.append("— ").append(StringUtils.hasText(fromName) ? fromName.trim() : "Lab Resource Platform");
        return sb.toString();
    }

    private String buildHtmlBody(Notification notification, String subject, String actionUrl) {
        String brand = HtmlUtils.htmlEscape(
                StringUtils.hasText(fromName) ? fromName.trim() : "Lab Resource Platform");
        String recipientName = HtmlUtils.htmlEscape(
                notification.getRecipient() != null && StringUtils.hasText(notification.getRecipient().getFullName())
                        ? notification.getRecipient().getFullName()
                        : "User");
        String safeSubject = HtmlUtils.htmlEscape(subject);
        String safeMessage = HtmlUtils.htmlEscape(
                StringUtils.hasText(notification.getMessage()) ? notification.getMessage() : "");
        String safeType = HtmlUtils.htmlEscape(
                StringUtils.hasText(notification.getType())
                        ? notification.getType().replace('_', ' ')
                        : "NOTIFICATION");
        String safeUrl = HtmlUtils.htmlEscape(actionUrl);

        return """
                <!DOCTYPE html>
                <html>
                <body style="margin:0;padding:24px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
                  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
                    <div style="background:#0f172a;padding:18px 24px;color:#ffffff;">
                      <div style="font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#94a3b8;">%s</div>
                      <div style="font-size:18px;font-weight:700;margin-top:4px;">%s</div>
                    </div>
                    <div style="padding:24px;">
                      <p style="margin:0 0 12px;font-size:14px;color:#334155;">Hello %s,</p>
                      <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#1e293b;">%s</p>
                      <a href="%s" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">Open Dashboard</a>
                    </div>
                    <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
                      Sent by %s &middot; Notification Type: %s
                    </div>
                  </div>
                </body>
                </html>
                """.formatted(brand, safeSubject, recipientName, safeMessage, safeUrl, brand, safeType);
    }
}
