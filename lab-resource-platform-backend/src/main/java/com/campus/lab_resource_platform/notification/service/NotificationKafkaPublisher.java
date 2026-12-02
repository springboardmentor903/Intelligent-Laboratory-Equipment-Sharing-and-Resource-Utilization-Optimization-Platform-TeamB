
package com.campus.lab_resource_platform.notification.service;

import com.campus.lab_resource_platform.notification.entity.Notification;
import com.campus.lab_resource_platform.notification.event.NotificationCreatedEvent;
import com.campus.lab_resource_platform.notification.repository.NotificationRepository;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.concurrent.TimeUnit;

@Component
public class NotificationKafkaPublisher {

    private static final Logger log = LoggerFactory.getLogger(NotificationKafkaPublisher.class);
    private static final String TOPIC = "lab.notifications";

    private final KafkaTemplate<String, NotificationCreatedEvent> kafkaTemplate;
    private final NotificationRepository notificationRepository;
    private final NotificationDeliveryService deliveryService;
    private final NotificationDeliveryDispatcher deliveryDispatcher;
    private final TransactionTemplate transactionTemplate;

    public NotificationKafkaPublisher(
            KafkaTemplate<String, NotificationCreatedEvent> kafkaTemplate,
            NotificationRepository notificationRepository,
            NotificationDeliveryService deliveryService,
            NotificationDeliveryDispatcher deliveryDispatcher,
            TransactionTemplate transactionTemplate) {
        this.kafkaTemplate = kafkaTemplate;
        this.notificationRepository = notificationRepository;
        this.deliveryService = deliveryService;
        this.deliveryDispatcher = deliveryDispatcher;
        this.transactionTemplate = transactionTemplate;
    }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void publishNotification(NotificationCreatedEvent event) {
        try {
            kafkaTemplate.send(
                    TOPIC,
                    String.valueOf(event.notificationId()),
                    event
            ).get(3, TimeUnit.SECONDS);
        } catch (Exception ex) {
            log.warn("Kafka unavailable for notification ID {}; dispatching directly: {}",
                    event.notificationId(), ex.getMessage());
            try {
                transactionTemplate.executeWithoutResult(status -> {
                    Notification notification = notificationRepository.findById(event.notificationId()).orElse(null);
                    if (notification != null) {
                        deliveryService.prepareDeliveries(notification);
                        deliveryDispatcher.dispatch(notification);
                    }
                });
            } catch (Exception dispatchEx) {
                log.warn("Fallback notification dispatch failed for ID {}: {}",
                        event.notificationId(), dispatchEx.getMessage());
            }
        }
    }
}
