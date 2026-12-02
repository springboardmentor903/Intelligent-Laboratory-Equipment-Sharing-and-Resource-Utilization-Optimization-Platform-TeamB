
package com.campus.lab_resource_platform.notification.service;

import com.campus.lab_resource_platform.notification.entity.NotificationDelivery;
import com.campus.lab_resource_platform.notification.entity.NotificationDeliveryStatus;
import com.campus.lab_resource_platform.notification.repository.NotificationDeliveryRepository;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

@Service
public class NotificationEmailService {

    private static final Logger log = LoggerFactory.getLogger(NotificationEmailService.class);
    private static final int MAX_ATTEMPTS = 3;

    private final JavaMailSender mailSender;
    private final NotificationDeliveryRepository deliveryRepository;

    @Value("${spring.mail.username:}")
    private String senderEmail;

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

        delivery.setAttemptCount(delivery.getAttemptCount() + 1);
        delivery.setLastAttemptAt(Instant.now());

        try {
            SimpleMailMessage mail = new SimpleMailMessage();

            mail.setTo(delivery.getNotification()
                    .getRecipient().getEmail());

            if (senderEmail != null && !senderEmail.isBlank()) {
                mail.setFrom(senderEmail);
            }

            mail.setSubject(delivery.getNotification().getTitle());

            String bodyText = delivery.getNotification().getMessage();
            if (delivery.getNotification().getReferenceType() != null
                    && delivery.getNotification().getReferenceId() != null) {
                String link = String.format(
                        "/app/%s/%d",
                        delivery.getNotification().getReferenceType().toLowerCase().replace('_', '-'),
                        delivery.getNotification().getReferenceId()
                );
                bodyText = bodyText + "\n\nRelevant Link: " + link;
            }

            mail.setText(bodyText);

            mailSender.send(mail);

            delivery.setStatus(NotificationDeliveryStatus.SENT);
            delivery.setSentAt(Instant.now());
            delivery.setNextRetryAt(null);
            delivery.setLastError(null);
            log.info("Email notification sent to {} (notification ID {}, subject: '{}')",
                    delivery.getNotification().getRecipient().getEmail(),
                    delivery.getNotification().getId(),
                    delivery.getNotification().getTitle());

        } catch (MailException exception) {

            delivery.setStatus(NotificationDeliveryStatus.FAILED);
            delivery.setLastError(exception.getMessage());
            log.warn("Failed to send email notification to {} (notification ID {}): {}",
                    delivery.getNotification().getRecipient().getEmail(),
                    delivery.getNotification().getId(),
                    exception.getMessage());

            if (delivery.getAttemptCount() < MAX_ATTEMPTS) {
                delivery.setNextRetryAt(
                        Instant.now().plusSeconds(300));
            } else {
                delivery.setNextRetryAt(null);
            }
        }

        deliveryRepository.save(delivery);
    }
}
