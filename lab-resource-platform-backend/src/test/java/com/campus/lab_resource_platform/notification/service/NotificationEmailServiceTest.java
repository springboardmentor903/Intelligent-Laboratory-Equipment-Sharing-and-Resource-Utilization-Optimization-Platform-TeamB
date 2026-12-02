package com.campus.lab_resource_platform.notification.service;

import com.campus.lab_resource_platform.notification.entity.Notification;
import com.campus.lab_resource_platform.notification.entity.NotificationChannel;
import com.campus.lab_resource_platform.notification.entity.NotificationDelivery;
import com.campus.lab_resource_platform.notification.entity.NotificationDeliveryStatus;
import com.campus.lab_resource_platform.notification.repository.NotificationDeliveryRepository;
import com.campus.lab_resource_platform.user.entity.User;
import jakarta.mail.Session;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Properties;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class NotificationEmailServiceTest {

    @Mock
    private JavaMailSender mailSender;

    @Mock
    private NotificationDeliveryRepository deliveryRepository;

    @Test
    void sendEmail_usesConfiguredMailFromAndMarksSent() throws Exception {
        NotificationEmailService service = new NotificationEmailService(mailSender, deliveryRepository);
        ReflectionTestUtils.setField(service, "configuredFromEmail", "sender@example.com");
        ReflectionTestUtils.setField(service, "smtpUsername", "login@smtp-brevo.com");
        ReflectionTestUtils.setField(service, "fromName", "Lab Resource Platform");
        ReflectionTestUtils.setField(service, "frontendBaseUrl", "http://localhost:5173");

        MimeMessage mimeMessage = new MimeMessage(Session.getInstance(new Properties()));
        when(mailSender.createMimeMessage()).thenReturn(mimeMessage);

        NotificationDelivery delivery = buildDelivery("researcher@example.com");

        service.sendEmail(delivery);

        verify(mailSender).send(mimeMessage);
        InternetAddress from = (InternetAddress) mimeMessage.getFrom()[0];
        assertThat(from.getAddress()).isEqualTo("sender@example.com");
        assertThat(from.getPersonal()).isEqualTo("Lab Resource Platform");
        assertThat(delivery.getStatus()).isEqualTo(NotificationDeliveryStatus.SENT);
        assertThat(delivery.getSentAt()).isNotNull();
        verify(deliveryRepository).save(delivery);
    }

    @Test
    void sendEmail_marksFailedAndSchedulesRetryOnMailException() {
        NotificationEmailService service = new NotificationEmailService(mailSender, deliveryRepository);
        ReflectionTestUtils.setField(service, "configuredFromEmail", "sender@example.com");
        ReflectionTestUtils.setField(service, "fromName", "Lab Resource Platform");
        ReflectionTestUtils.setField(service, "frontendBaseUrl", "http://localhost:5173");

        MimeMessage mimeMessage = new MimeMessage(Session.getInstance(new Properties()));
        when(mailSender.createMimeMessage()).thenReturn(mimeMessage);
        doThrow(new MailSendException("SMTP relay error")).when(mailSender).send(mimeMessage);

        NotificationDelivery delivery = buildDelivery("researcher@example.com");

        service.sendEmail(delivery);

        assertThat(delivery.getStatus()).isEqualTo(NotificationDeliveryStatus.FAILED);
        assertThat(delivery.getNextRetryAt()).isNotNull();
        assertThat(delivery.getLastError()).contains("SMTP relay error");
        verify(deliveryRepository).save(delivery);
    }

    private NotificationDelivery buildDelivery(String recipientEmail) {
        User recipient = new User();
        recipient.setFullName("Test User");
        recipient.setEmail(recipientEmail);

        Notification notification = new Notification();
        notification.setId(42L);
        notification.setRecipient(recipient);
        notification.setType("BOOKING_CONFIRMED");
        notification.setTitle("Booking Confirmed");
        notification.setMessage("Your booking request has been approved.");
        notification.setReferenceType("BOOKING");
        notification.setReferenceId(42L);

        NotificationDelivery delivery = new NotificationDelivery();
        delivery.setNotification(notification);
        delivery.setChannel(NotificationChannel.EMAIL);
        delivery.setStatus(NotificationDeliveryStatus.PENDING);
        return delivery;
    }
}
