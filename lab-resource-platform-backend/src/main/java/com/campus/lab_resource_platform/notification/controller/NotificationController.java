
package com.campus.lab_resource_platform.notification.controller;

import com.campus.lab_resource_platform.notification.dto.NotificationResponse;
import com.campus.lab_resource_platform.notification.service.EmailJsService;
import com.campus.lab_resource_platform.notification.service.NotificationEmailService;
import com.campus.lab_resource_platform.notification.service.NotificationService;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/notifications")
public class NotificationController {

    private final NotificationService notificationService;
    private final NotificationEmailService notificationEmailService;

    public NotificationController(
            NotificationService notificationService,
            NotificationEmailService notificationEmailService) {
        this.notificationService = notificationService;
        this.notificationEmailService = notificationEmailService;
    }

    @GetMapping
    public ResponseEntity<Page<NotificationResponse>> getMyNotifications(
            Authentication authentication,
            @RequestParam(required = false) String type,
            @RequestParam(defaultValue = "false") boolean unreadOnly,
            @PageableDefault(size = 20, sort = "createdAt") Pageable pageable) {

        return ResponseEntity.ok(
                notificationService.getMyNotifications(
                        authentication.getName(),
                        type,
                        unreadOnly,
                        pageable));
    }

    @GetMapping("/unread-count")
    public ResponseEntity<Map<String, Long>> getUnreadCount(
            Authentication authentication) {

        return ResponseEntity.ok(Map.of(
                "unreadCount",
                notificationService.getUnreadCount(authentication.getName())));
    }

    @PatchMapping("/{id}/read")
    public ResponseEntity<Void> markAsRead(
            Authentication authentication,
            @PathVariable Long id) {

        notificationService.markAsRead(authentication.getName(), id);
        return ResponseEntity.noContent().build();
    }

    @PatchMapping("/read-all")
    public ResponseEntity<Map<String, Integer>> markAllAsRead(
            Authentication authentication) {

        int updatedCount = notificationService.markAllAsRead(
                authentication.getName());

        return ResponseEntity.ok(Map.of("updatedCount", updatedCount));
    }

    @PostMapping("/test-email")
    @PreAuthorize("hasAnyRole('SYSTEM_ADMINISTRATOR', 'INSTITUTION_ADMINISTRATOR')")
    public ResponseEntity<Map<String, Object>> sendTestEmail(
            Authentication authentication,
            @RequestBody(required = false) Map<String, String> body) {
        String toEmail = body != null && body.get("toEmail") != null && !body.get("toEmail").isBlank()
                ? body.get("toEmail").trim()
                : authentication.getName();
        String toName = body != null ? body.get("toName") : null;

        EmailJsService.EmailSendResult result = notificationEmailService.sendTestEmail(toEmail, toName);
        if (!result.accepted()) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of(
                    "accepted", false,
                    "detail", result.detail()
            ));
        }
        return ResponseEntity.ok(Map.of(
                "accepted", true,
                "toEmail", toEmail,
                "detail", result.detail()
        ));
    }
}
