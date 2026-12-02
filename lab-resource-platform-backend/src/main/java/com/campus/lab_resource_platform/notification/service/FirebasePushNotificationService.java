
package com.campus.lab_resource_platform.notification.service;

import com.campus.lab_resource_platform.notification.entity.Notification;
import com.campus.lab_resource_platform.notification.entity.NotificationDelivery;
import com.campus.lab_resource_platform.notification.entity.NotificationDeliveryStatus;
import com.campus.lab_resource_platform.notification.entity.NotificationDeviceToken;
import com.campus.lab_resource_platform.notification.repository.NotificationDeliveryRepository;
import com.campus.lab_resource_platform.notification.repository.NotificationDeviceTokenRepository;

import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.BatchResponse;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingException;
import com.google.firebase.messaging.MulticastMessage;
import com.google.firebase.messaging.SendResponse;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

@Service
public class FirebasePushNotificationService {

    private static final Logger log =
            LoggerFactory.getLogger(FirebasePushNotificationService.class);

    private static final int MAX_ATTEMPTS = 3;

    private final NotificationDeviceTokenRepository tokenRepository;
    private final NotificationDeliveryRepository deliveryRepository;
    private final ObjectProvider<FirebaseApp> firebaseAppProvider;

    public FirebasePushNotificationService(
            NotificationDeviceTokenRepository tokenRepository,
            NotificationDeliveryRepository deliveryRepository,
            ObjectProvider<FirebaseApp> firebaseAppProvider) {
        this.tokenRepository = tokenRepository;
        this.deliveryRepository = deliveryRepository;
        this.firebaseAppProvider = firebaseAppProvider;
    }

    @Transactional
    public void sendPush(NotificationDelivery delivery) {

        if (delivery.getStatus() != NotificationDeliveryStatus.PENDING
                && delivery.getStatus() != NotificationDeliveryStatus.FAILED) {
            return;
        }

        if (delivery.getAttemptCount() >= MAX_ATTEMPTS) {
            return;
        }

        FirebaseApp firebaseApp = firebaseAppProvider.getIfAvailable();
        if (firebaseApp == null) {
            markSkipped(delivery, "Firebase credentials not configured.");
            return;
        }

        Notification notification = delivery.getNotification();

        List<NotificationDeviceToken> devices =
                tokenRepository.findByUserAndActiveTrue(
                        notification.getRecipient());

        if (devices.isEmpty()) {
            markSkipped(delivery, "No active push devices registered.");
            return;
        }

        delivery.setAttemptCount(delivery.getAttemptCount() + 1);
        delivery.setLastAttemptAt(Instant.now());

        try {
            List<String> tokens = devices.stream()
                    .map(NotificationDeviceToken::getToken)
                    .toList();

            MulticastMessage message = MulticastMessage.builder()
                    .addAllTokens(tokens)
                    .setNotification(
                            com.google.firebase.messaging.Notification.builder()
                                    .setTitle(notification.getTitle())
                                    .setBody(notification.getMessage())
                                    .build())
                    .putData("notificationId", notification.getId().toString())
                    .putData("type", notification.getType())
                    .build();

            BatchResponse response = FirebaseMessaging.getInstance(firebaseApp)
                    .sendEachForMulticast(message);

            List<SendResponse> responses = response.getResponses();

            for (int i = 0; i < responses.size(); i++) {
                SendResponse sendResponse = responses.get(i);

                if (!sendResponse.isSuccessful()
                        && sendResponse.getException() != null) {

                    FirebaseMessagingException exception =
                            sendResponse.getException();

                    String errorCode = exception.getMessagingErrorCode() == null
                            ? ""
                            : exception.getMessagingErrorCode().name();

                    if ("UNREGISTERED".equals(errorCode)) {
                        devices.get(i).setActive(false);
                    }

                    log.warn("Push delivery failed for device {}: {}",
                            devices.get(i).getId(), exception.getMessage());
                }
            }

            tokenRepository.saveAll(devices);

            if (response.getSuccessCount() > 0) {
                delivery.setStatus(NotificationDeliveryStatus.SENT);
                delivery.setSentAt(Instant.now());
                delivery.setNextRetryAt(null);
                delivery.setLastError(null);
            } else {
                markFailed(delivery,
                        "Firebase could not deliver to any registered device.");
            }

        } catch (FirebaseMessagingException exception) {
            log.error("Firebase push delivery failed for notification {}",
                    notification.getId(), exception);

            markFailed(delivery, exception.getMessage());
        }

        deliveryRepository.save(delivery);
    }

    private void markSkipped(NotificationDelivery delivery, String reason) {
        delivery.setStatus(NotificationDeliveryStatus.SKIPPED);
        delivery.setLastError(reason);
        delivery.setNextRetryAt(null);
        deliveryRepository.save(delivery);
    }

    private void markFailed(NotificationDelivery delivery, String reason) {
        delivery.setStatus(NotificationDeliveryStatus.FAILED);
        delivery.setLastError(reason);

        if (delivery.getAttemptCount() < MAX_ATTEMPTS) {
            delivery.setNextRetryAt(Instant.now().plusSeconds(300));
        } else {
            delivery.setNextRetryAt(null);
        }
    }
}
