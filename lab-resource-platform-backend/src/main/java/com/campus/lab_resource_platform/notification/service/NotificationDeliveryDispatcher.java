
package com.campus.lab_resource_platform.notification.service;

import com.campus.lab_resource_platform.notification.entity.Notification;
import com.campus.lab_resource_platform.notification.entity.NotificationChannel;
import com.campus.lab_resource_platform.notification.entity.NotificationDelivery;
import com.campus.lab_resource_platform.notification.entity.NotificationDeliveryStatus;
import com.campus.lab_resource_platform.notification.repository.NotificationDeliveryRepository;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class NotificationDeliveryDispatcher {

    private final NotificationDeliveryRepository deliveryRepository;
    private final NotificationEmailService emailService;
    private final FirebasePushNotificationService pushService;

    public NotificationDeliveryDispatcher(
            NotificationDeliveryRepository deliveryRepository,
            NotificationEmailService emailService,
            FirebasePushNotificationService pushService) {
        this.deliveryRepository = deliveryRepository;
        this.emailService = emailService;
        this.pushService = pushService;
    }

    @Transactional
    public void dispatch(Notification notification) {

        List<NotificationDelivery> deliveries =
                deliveryRepository.findByNotification(notification);

        for (NotificationDelivery delivery : deliveries) {

            if (delivery.getStatus() != NotificationDeliveryStatus.PENDING) {
                continue;
            }

            if (delivery.getChannel() == NotificationChannel.EMAIL) {
                emailService.sendEmail(delivery);

            } else if (delivery.getChannel() == NotificationChannel.WEB_PUSH) {
                pushService.sendPush(delivery);
            }
        }
    }
}
