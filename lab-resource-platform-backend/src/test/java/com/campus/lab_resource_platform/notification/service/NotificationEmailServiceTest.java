package com.campus.lab_resource_platform.notification.service;

import com.campus.lab_resource_platform.notification.entity.Notification;
import com.campus.lab_resource_platform.notification.entity.NotificationDelivery;
import com.campus.lab_resource_platform.notification.entity.NotificationDeliveryStatus;
import com.campus.lab_resource_platform.notification.repository.NotificationDeliveryRepository;
import com.campus.lab_resource_platform.user.entity.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.util.Map;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

@ExtendWith(MockitoExtension.class)
class NotificationEmailServiceTest {

    private static final String EMAILJS_URL = "https://api.emailjs.com/api/v1.0/email/send";

    @Mock
    private NotificationDeliveryRepository deliveryRepository;

    @Mock
    private EmailJsService mockEmailJsService;

    private NotificationEmailService notificationEmailService;

    @BeforeEach
    void setUp() {
        notificationEmailService = new NotificationEmailService(mockEmailJsService, deliveryRepository);
        ReflectionTestUtils.setField(notificationEmailService, "frontendBaseUrl", "https://lab-frontend.onrender.com");
    }

    @Test
    void emailJsService_returnsAcceptedOn200OkAndSendsExpectedPayload() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        EmailJsService emailJsService = new EmailJsService(
                builder.build(), EMAILJS_URL, "service_test", "template_test", "pub_key", "priv_secret_123");

        server.expect(requestTo(EMAILJS_URL))
                .andExpect(method(HttpMethod.POST))
                .andExpect(content().contentType(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.service_id").value("service_test"))
                .andExpect(jsonPath("$.template_id").value("template_test"))
                .andExpect(jsonPath("$.user_id").value("pub_key"))
                .andExpect(jsonPath("$.accessToken").value("priv_secret_123"))
                .andExpect(jsonPath("$.template_params.to_email").value("researcher@campus.edu"))
                .andRespond(withSuccess("OK", MediaType.TEXT_PLAIN));

        EmailJsService.EmailSendResult result = emailJsService.send(
                "researcher@campus.edu",
                Map.of("to_email", "researcher@campus.edu", "subject", "Booking Approved"));

        assertTrue(result.accepted());
        assertFalse(result.retryable());
        server.verify();
    }

    @Test
    void emailJsService_marks401UnauthorizedNonRetryableAndDoesNotLeakSecret() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        EmailJsService emailJsService = new EmailJsService(
                builder.build(), EMAILJS_URL, "service_test", "template_test", "pub_key", "super_secret_token");

        server.expect(requestTo(EMAILJS_URL))
                .andRespond(withUnauthorizedRequest().body("Invalid accessToken"));

        EmailJsService.EmailSendResult result = emailJsService.send(
                "researcher@campus.edu",
                Map.of("to_email", "researcher@campus.edu"));

        assertFalse(result.accepted());
        assertFalse(result.retryable());
        assertFalse(result.detail().contains("super_secret_token"));
        assertTrue(result.detail().contains("401") || result.detail().toLowerCase().contains("authentication"));
        server.verify();
    }

    @Test
    void emailJsService_marks429RateLimitNonRetryable() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        EmailJsService emailJsService = new EmailJsService(
                builder.build(), EMAILJS_URL, "service_test", "template_test", "pub_key", "priv_key");

        server.expect(requestTo(EMAILJS_URL))
                .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));

        EmailJsService.EmailSendResult result = emailJsService.send(
                "researcher@campus.edu",
                Map.of("to_email", "researcher@campus.edu"));

        assertFalse(result.accepted());
        assertFalse(result.retryable());
        server.verify();
    }

    @Test
    void emailJsService_marks500ServerErrorRetryable() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        EmailJsService emailJsService = new EmailJsService(
                builder.build(), EMAILJS_URL, "service_test", "template_test", "pub_key", "priv_key");

        server.expect(requestTo(EMAILJS_URL))
                .andRespond(withServerError());

        EmailJsService.EmailSendResult result = emailJsService.send(
                "researcher@campus.edu",
                Map.of("to_email", "researcher@campus.edu"));

        assertFalse(result.accepted());
        assertTrue(result.retryable());
        server.verify();
    }

    @Test
    void emailJsService_rejectsInvalidRecipientWithoutHttpCall() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        EmailJsService emailJsService = new EmailJsService(
                builder.build(), EMAILJS_URL, "service_test", "template_test", "pub_key", "priv_key");

        EmailJsService.EmailSendResult result = emailJsService.send("not-an-email", Map.of());

        assertFalse(result.accepted());
        assertFalse(result.retryable());
        server.verify();
    }

    @Test
    void sendEmail_marksSentAndPopulatesBookingTemplateParams() {
        User recipient = new User();
        recipient.setEmail("student@campus.edu");
        recipient.setFullName("Ada Lovelace");

        Notification notification = new Notification();
        notification.setId(42L);
        notification.setRecipient(recipient);
        notification.setType("BOOKING_APPROVED");
        notification.setTitle("Booking Approved");
        notification.setMessage("Your booking for Electron Microscope was approved.");
        notification.setReferenceType("BOOKING");
        notification.setReferenceId(99L);

        NotificationDelivery delivery = new NotificationDelivery();
        delivery.setNotification(notification);
        delivery.setStatus(NotificationDeliveryStatus.PENDING);

        when(mockEmailJsService.isValidRecipientEmail("student@campus.edu")).thenReturn(true);
        when(mockEmailJsService.send(eq("student@campus.edu"), any()))
                .thenReturn(EmailJsService.EmailSendResult.accepted("Accepted by EmailJS"));

        notificationEmailService.sendEmail(delivery);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, Object>> paramsCaptor = ArgumentCaptor.forClass(Map.class);
        verify(mockEmailJsService).send(eq("student@campus.edu"), paramsCaptor.capture());

        Map<String, Object> params = paramsCaptor.getValue();
        assertEquals("student@campus.edu", params.get("to_email"));
        assertEquals("Ada Lovelace", params.get("to_name"));
        assertEquals("Booking Approved", params.get("subject"));
        assertEquals("99", params.get("booking_id"));
        assertEquals("APPROVED", params.get("booking_status"));
        assertEquals("APPROVED", params.get("status"));
        assertNotNull(params.get("booking_date"));
        assertNotNull(params.get("start_time"));
        assertNotNull(params.get("end_time"));
        assertEquals("Electron Microscope", params.get("equipment_name"));
        assertEquals("https://lab-frontend.onrender.com/dashboard/notifications", params.get("frontend_url"));

        assertEquals(NotificationDeliveryStatus.SENT, delivery.getStatus());
        assertEquals(1, delivery.getAttemptCount());
        assertNull(delivery.getNextRetryAt());
        assertNull(delivery.getLastError());
        verify(deliveryRepository).save(delivery);
    }

    @Test
    void sendEmail_schedulesRetryOnlyOnRetryableFailure() {
        User recipient = new User();
        recipient.setEmail("tech@campus.edu");
        recipient.setFullName("Tech User");

        Notification notification = new Notification();
        notification.setId(55L);
        notification.setRecipient(recipient);
        notification.setType("MAINTENANCE_REQUEST_CREATED");
        notification.setTitle("Maintenance Request");
        notification.setMessage("New maintenance request submitted.");
        notification.setReferenceType("MAINTENANCE_REQUEST");
        notification.setReferenceId(12L);

        NotificationDelivery delivery = new NotificationDelivery();
        delivery.setNotification(notification);
        delivery.setStatus(NotificationDeliveryStatus.PENDING);

        when(mockEmailJsService.isValidRecipientEmail("tech@campus.edu")).thenReturn(true);
        when(mockEmailJsService.send(eq("tech@campus.edu"), any()))
                .thenReturn(EmailJsService.EmailSendResult.rejected("EmailJS 503", true));

        notificationEmailService.sendEmail(delivery);

        assertEquals(NotificationDeliveryStatus.FAILED, delivery.getStatus());
        assertEquals(1, delivery.getAttemptCount());
        assertNotNull(delivery.getNextRetryAt());
        verify(deliveryRepository).save(delivery);
    }

    @Test
    void sendEmail_skipsInvalidRecipientEmail() {
        User recipient = new User();
        recipient.setEmail("bad-email");

        Notification notification = new Notification();
        notification.setId(70L);
        notification.setRecipient(recipient);

        NotificationDelivery delivery = new NotificationDelivery();
        delivery.setNotification(notification);
        delivery.setStatus(NotificationDeliveryStatus.PENDING);

        when(mockEmailJsService.isValidRecipientEmail("bad-email")).thenReturn(false);

        notificationEmailService.sendEmail(delivery);

        assertEquals(NotificationDeliveryStatus.SKIPPED, delivery.getStatus());
        verify(mockEmailJsService, never()).send(any(), any());
        verify(deliveryRepository).save(delivery);
    }

    @Test
    void sendTestEmail_delegatesToEmailJsService() {
        when(mockEmailJsService.send(eq("admin@campus.edu"), any()))
                .thenReturn(EmailJsService.EmailSendResult.accepted("Accepted"));

        EmailJsService.EmailSendResult result = notificationEmailService.sendTestEmail("admin@campus.edu", "Admin");

        assertTrue(result.accepted());
        verify(mockEmailJsService).send(eq("admin@campus.edu"), any());
    }
}
