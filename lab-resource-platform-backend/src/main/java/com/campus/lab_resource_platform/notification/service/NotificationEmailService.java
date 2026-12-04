
package com.campus.lab_resource_platform.notification.service;

import com.campus.lab_resource_platform.booking.entity.Booking;
import com.campus.lab_resource_platform.booking.repository.BookingRepository;
import com.campus.lab_resource_platform.notification.entity.Notification;
import com.campus.lab_resource_platform.notification.entity.NotificationDelivery;
import com.campus.lab_resource_platform.notification.entity.NotificationDeliveryStatus;
import com.campus.lab_resource_platform.notification.repository.NotificationDeliveryRepository;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.Map;

@Service
public class NotificationEmailService {

    private static final Logger log = LoggerFactory.getLogger(NotificationEmailService.class);
    private static final int MAX_ATTEMPTS = 2;
    private static final ZoneId IST_ZONE = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter BOOKING_DATE_FORMATTER = DateTimeFormatter.ofPattern("dd MMM yyyy");
    private static final DateTimeFormatter BOOKING_TIME_FORMATTER = DateTimeFormatter.ofPattern("hh:mm a");

    private final EmailJsService emailJsService;
    private final NotificationDeliveryRepository deliveryRepository;

    @Autowired(required = false)
    private BookingRepository bookingRepository;

    @Value("${app.frontend.base-url:http://localhost:5173}")
    private String frontendBaseUrl;

    public NotificationEmailService(
            EmailJsService emailJsService,
            NotificationDeliveryRepository deliveryRepository) {
        this.emailJsService = emailJsService;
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

        if (!emailJsService.isValidRecipientEmail(recipientEmail)) {
            delivery.setStatus(NotificationDeliveryStatus.SKIPPED);
            delivery.setLastError("Recipient email address is missing or invalid.");
            delivery.setNextRetryAt(null);
            deliveryRepository.save(delivery);
            return;
        }

        delivery.setAttemptCount(delivery.getAttemptCount() + 1);
        delivery.setLastAttemptAt(Instant.now());

        Map<String, Object> templateParams = buildTemplateParams(notification, recipientEmail.trim());
        EmailJsService.EmailSendResult result = emailJsService.send(recipientEmail.trim(), templateParams);

        if (result.accepted()) {
            delivery.setStatus(NotificationDeliveryStatus.SENT);
            delivery.setSentAt(Instant.now());
            delivery.setNextRetryAt(null);
            delivery.setLastError(null);
            log.info("Notification ID {} email accepted by EmailJS for {} (subject: '{}')",
                    notification.getId(), recipientEmail.trim(), templateParams.get("subject"));
        } else {
            delivery.setStatus(NotificationDeliveryStatus.FAILED);
            delivery.setLastError(result.detail());
            if (result.retryable() && delivery.getAttemptCount() < MAX_ATTEMPTS) {
                delivery.setNextRetryAt(Instant.now().plusSeconds(600));
            } else {
                delivery.setNextRetryAt(null);
            }
            log.warn("Notification ID {} email not accepted by EmailJS for {}: {}",
                    notification.getId(), recipientEmail.trim(), result.detail());
        }

        deliveryRepository.save(delivery);
    }

    public EmailJsService.EmailSendResult sendTestEmail(String toEmail, String toName) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("to_email", toEmail);
        params.put("email", toEmail);
        params.put("to_name", StringUtils.hasText(toName) ? toName.trim() : "User");
        params.put("name", StringUtils.hasText(toName) ? toName.trim() : "User");
        params.put("subject", "Lab Resource Platform - EmailJS Test");
        params.put("title", "Lab Resource Platform - EmailJS Test");
        params.put("message", "This is a test email verifying backend EmailJS integration.");
        params.put("booking_id", "");
        params.put("equipment_name", "");
        params.put("booking_date", "");
        params.put("start_time", "");
        params.put("end_time", "");
        params.put("booking_status", "");
        params.put("status", "");
        params.put("notification_type", "TEST_EMAIL");
        params.put("reference_type", "SYSTEM");
        params.put("reference_id", "");
        params.put("frontend_url", normalizeFrontendBaseUrl() + "/dashboard");
        return emailJsService.send(toEmail, params);
    }

    private Map<String, Object> buildTemplateParams(Notification notification, String recipientEmail) {
        String recipientName = notification.getRecipient() != null
                && StringUtils.hasText(notification.getRecipient().getFullName())
                ? notification.getRecipient().getFullName().trim()
                : "User";
        String subject = StringUtils.hasText(notification.getTitle())
                ? notification.getTitle().trim()
                : "Lab Resource Platform Notification";
        String message = StringUtils.hasText(notification.getMessage())
                ? notification.getMessage().trim()
                : "";
        String refType = notification.getReferenceType() != null
                ? notification.getReferenceType().trim().toUpperCase()
                : "";
        String refId = notification.getReferenceId() != null
                ? String.valueOf(notification.getReferenceId())
                : "";
        String notificationType = notification.getType() != null
                ? notification.getType().trim().toUpperCase()
                : "GENERAL";

        String bookingId = "BOOKING".equals(refType) ? refId : "";
        String bookingStatus = inferBookingStatus(notificationType);
        String equipmentName = extractEquipmentName(message);
        String bookingDate = "";
        String startTime = "";
        String endTime = "";

        if ("BOOKING".equals(refType) && notification.getReferenceId() != null && bookingRepository != null) {
            try {
                Booking booking = bookingRepository.findById(notification.getReferenceId()).orElse(null);
                if (booking != null) {
                    if (booking.getEquipment() != null && StringUtils.hasText(booking.getEquipment().getName())) {
                        equipmentName = booking.getEquipment().getName().trim();
                    }
                    if (booking.getStartTime() != null) {
                        bookingDate = BOOKING_DATE_FORMATTER.format(booking.getStartTime().atZone(IST_ZONE));
                        startTime = BOOKING_TIME_FORMATTER.format(booking.getStartTime().atZone(IST_ZONE));
                    }
                    if (booking.getEndTime() != null) {
                        endTime = BOOKING_TIME_FORMATTER.format(booking.getEndTime().atZone(IST_ZONE));
                    }
                    if (booking.getStatus() != null) {
                        bookingStatus = booking.getStatus().name();
                    }
                }
            } catch (Exception ex) {
                log.debug("Could not enrich email template params from booking {}: {}",
                        notification.getReferenceId(), ex.getMessage());
            }
        }

        String actionUrl = buildActionUrl(refType);

        Map<String, Object> params = new LinkedHashMap<>();
        params.put("to_email", recipientEmail);
        params.put("email", recipientEmail);
        params.put("to_name", recipientName);
        params.put("name", recipientName);
        params.put("subject", subject);
        params.put("title", subject);
        params.put("message", message);
        params.put("booking_id", bookingId);
        params.put("equipment_name", equipmentName);
        params.put("booking_date", bookingDate);
        params.put("start_time", startTime);
        params.put("end_time", endTime);
        params.put("booking_status", bookingStatus);
        params.put("status", bookingStatus);
        params.put("notification_type", notificationType);
        params.put("reference_type", refType);
        params.put("reference_id", refId);
        params.put("frontend_url", actionUrl);
        return params;
    }

    private String inferBookingStatus(String notificationType) {
        return switch (notificationType) {
            case "BOOKING_CREATED" -> "PENDING_APPROVAL";
            case "BOOKING_APPROVED" -> "APPROVED";
            case "BOOKING_CONFIRMED" -> "CONFIRMED";
            case "BOOKING_REJECTED" -> "REJECTED";
            case "BOOKING_CANCELLED" -> "CANCELLED";
            case "BOOKING_REMINDER" -> "CONFIRMED";
            default -> "";
        };
    }

    private String extractEquipmentName(String message) {
        if (!StringUtils.hasText(message)) {
            return "";
        }
        String lower = message.toLowerCase();
        int idx = lower.indexOf(" for equipment ");
        int offset = 15;
        if (idx < 0) {
            idx = lower.indexOf(" for ");
            offset = 5;
        }
        if (idx < 0) {
            return "";
        }
        String tail = message.substring(idx + offset).trim();
        for (String stop : new String[]{" has been ", " was ", " is ", " (status", "."}) {
            int stopIdx = tail.toLowerCase().indexOf(stop);
            if (stopIdx > 0) {
                tail = tail.substring(0, stopIdx).trim();
            }
        }
        return tail;
    }

    private String normalizeFrontendBaseUrl() {
        return StringUtils.hasText(frontendBaseUrl)
                ? frontendBaseUrl.trim().replaceAll("/+$", "")
                : "http://localhost:5173";
    }

    private String buildActionUrl(String refType) {
        String base = normalizeFrontendBaseUrl();
        String path = switch (refType) {
            case "ACCESS_REQUEST", "SHARING_AGREEMENT" -> "/dashboard/sharing/agreements";
            case "INVOICE" -> "/dashboard/billing/invoices";
            case "MAINTENANCE", "MAINTENANCE_REQUEST", "WORK_ORDER" -> "/dashboard/maintenance";
            case "CALIBRATION" -> "/dashboard/calibration";
            default -> "/dashboard/notifications";
        };
        return base + path;
    }
}
