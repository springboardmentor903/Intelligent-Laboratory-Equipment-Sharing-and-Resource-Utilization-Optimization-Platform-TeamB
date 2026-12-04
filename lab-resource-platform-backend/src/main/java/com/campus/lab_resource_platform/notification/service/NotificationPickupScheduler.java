
package com.campus.lab_resource_platform.notification.service;

import com.campus.lab_resource_platform.notification.entity.Notification;
import com.campus.lab_resource_platform.notification.repository.NotificationRepository;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.List;

@Component
public class NotificationPickupScheduler {

    private static final Logger log =
            LoggerFactory.getLogger(NotificationPickupScheduler.class);

    private final NotificationRepository notificationRepository;
    private final NotificationDeliveryService deliveryService;
    private final NotificationDeliveryDispatcher deliveryDispatcher;
    private final TransactionTemplate transactionTemplate;

    public NotificationPickupScheduler(
            NotificationRepository notificationRepository,
            NotificationDeliveryService deliveryService,
            NotificationDeliveryDispatcher deliveryDispatcher,
            TransactionTemplate transactionTemplate) {
        this.notificationRepository = notificationRepository;
        this.deliveryService = deliveryService;
        this.deliveryDispatcher = deliveryDispatcher;
        this.transactionTemplate = transactionTemplate;
    }

    @Scheduled(fixedDelay = 60000)
    public void pickupUndeliveredNotifications() {

        Instant cutoff = Instant.now().minusSeconds(120);

        List<Notification> notifications =
                notificationRepository
                        .findNotificationsWithoutDeliveriesBefore(cutoff);

        for (Notification notification : notifications) {
            try {
                Long notificationId = notification.getId();
                transactionTemplate.executeWithoutResult(status -> {
                    Notification managed = notificationRepository.findById(notificationId).orElse(null);
                    if (managed != null) {
                        deliveryService.prepareDeliveries(managed);
                        deliveryDispatcher.dispatch(managed);
                    }
                });
            } catch (Exception dispatchException) {
                log.error(
                        "Could not dispatch undelivered notification ID {}",
                        notification.getId(),
                        dispatchException);
            }
        }
    }
}
