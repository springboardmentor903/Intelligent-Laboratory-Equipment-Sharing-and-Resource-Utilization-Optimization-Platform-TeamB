
package com.campus.lab_resource_platform.notification.service;

import com.campus.lab_resource_platform.notification.entity.Notification;
import com.campus.lab_resource_platform.notification.event.NotificationCreatedEvent;
import com.campus.lab_resource_platform.notification.repository.NotificationRepository;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Dispatches notification deliveries asynchronously immediately after the originating
 * database transaction commits, without publishing email notifications to Kafka or
 * waiting for Kafka consumers.
 */
@Component
public class NotificationKafkaPublisher {

    private static final Logger log = LoggerFactory.getLogger(NotificationKafkaPublisher.class);

    private final NotificationRepository notificationRepository;
    private final NotificationDeliveryService deliveryService;
    private final NotificationDeliveryDispatcher deliveryDispatcher;
    private final TransactionTemplate transactionTemplate;

    public NotificationKafkaPublisher(
            NotificationRepository notificationRepository,
            NotificationDeliveryService deliveryService,
            NotificationDeliveryDispatcher deliveryDispatcher,
            TransactionTemplate transactionTemplate) {
        this.notificationRepository = notificationRepository;
        this.deliveryService = deliveryService;
        this.deliveryDispatcher = deliveryDispatcher;
        this.transactionTemplate = transactionTemplate;
    }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void publishNotification(NotificationCreatedEvent event) {
        try {
            transactionTemplate.executeWithoutResult(status -> {
                Notification notification = notificationRepository.findById(event.notificationId()).orElse(null);
                if (notification != null) {
                    deliveryService.prepareDeliveries(notification);
                    deliveryDispatcher.dispatch(notification);
                }
            });
        } catch (Exception ex) {
            log.warn("Direct notification dispatch failed for ID {}: {}",
                    event.notificationId(), ex.getMessage());
        }
    }
}
