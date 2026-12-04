
package com.campus.lab_resource_platform.notification.service;

import com.campus.lab_resource_platform.notification.entity.NotificationChannel;
import com.campus.lab_resource_platform.notification.entity.NotificationDelivery;
import com.campus.lab_resource_platform.notification.entity.NotificationDeliveryStatus;
import com.campus.lab_resource_platform.notification.repository.NotificationDeliveryRepository;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.List;

@Component
public class NotificationRetryScheduler {

    private static final Logger log =
            LoggerFactory.getLogger(NotificationRetryScheduler.class);

    private final NotificationDeliveryRepository deliveryRepository;
    private final NotificationEmailService emailService;
    private final FirebasePushNotificationService pushService;
    private final TransactionTemplate transactionTemplate;

    public NotificationRetryScheduler(
            NotificationDeliveryRepository deliveryRepository,
            NotificationEmailService emailService,
            FirebasePushNotificationService pushService,
            TransactionTemplate transactionTemplate) {
        this.deliveryRepository = deliveryRepository;
        this.emailService = emailService;
        this.pushService = pushService;
        this.transactionTemplate = transactionTemplate;
    }

    @Scheduled(fixedDelay = 300000)
    public void retryFailedDeliveries() {

        List<NotificationDelivery> failedDeliveries =
                deliveryRepository.findByStatusAndNextRetryAtLessThanEqual(
                        NotificationDeliveryStatus.FAILED,
                        Instant.now());

        for (NotificationDelivery delivery : failedDeliveries) {
            try {
                if (delivery.getAttemptCount() >= 2) {
                    continue;
                }

                Long deliveryId = delivery.getId();
                transactionTemplate.executeWithoutResult(status -> {
                    NotificationDelivery managed = deliveryRepository.findById(deliveryId).orElse(null);
                    if (managed == null) {
                        return;
                    }
                    if (managed.getChannel() == NotificationChannel.EMAIL) {
                        emailService.sendEmail(managed);
                    } else if (managed.getChannel() == NotificationChannel.WEB_PUSH) {
                        pushService.sendPush(managed);
                    }
                });

            } catch (Exception exception) {
                log.error(
                        "Failed to retry notification delivery ID {}",
                        delivery.getId(),
                        exception);
            }
        }
    }
}
