
package com.campus.lab_resource_platform.notification.service;

import com.campus.lab_resource_platform.notification.entity.Notification;
import com.campus.lab_resource_platform.notification.repository.NotificationRepository;
import com.campus.lab_resource_platform.notification.event.NotificationCreatedEvent;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.List;
import java.util.concurrent.TimeUnit;

@Component
public class NotificationPickupScheduler {

    private static final Logger log =
            LoggerFactory.getLogger(NotificationPickupScheduler.class);

    private static final String TOPIC = "lab.notifications";

    private final NotificationRepository notificationRepository;
    private final KafkaTemplate<String, NotificationCreatedEvent> kafkaTemplate;
    private final NotificationDeliveryService deliveryService;
    private final NotificationDeliveryDispatcher deliveryDispatcher;
    private final TransactionTemplate transactionTemplate;

    public NotificationPickupScheduler(
            NotificationRepository notificationRepository,
            KafkaTemplate<String, NotificationCreatedEvent> kafkaTemplate,
            NotificationDeliveryService deliveryService,
            NotificationDeliveryDispatcher deliveryDispatcher,
            TransactionTemplate transactionTemplate) {
        this.notificationRepository = notificationRepository;
        this.kafkaTemplate = kafkaTemplate;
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
                NotificationCreatedEvent event =
                        new NotificationCreatedEvent(notification.getId());

                kafkaTemplate.send(
                        TOPIC,
                        notification.getId().toString(),
                        event).get(3, TimeUnit.SECONDS);

                log.info(
                        "Republished notification ID {} to Kafka",
                        notification.getId());

            } catch (Exception exception) {
                log.warn(
                        "Kafka unavailable for undelivered notification ID {}; dispatching directly: {}",
                        notification.getId(),
                        exception.getMessage());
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
}
