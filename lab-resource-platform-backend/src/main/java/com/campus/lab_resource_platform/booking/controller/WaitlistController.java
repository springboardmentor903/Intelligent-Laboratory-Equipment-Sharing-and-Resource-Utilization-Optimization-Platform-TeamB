package com.campus.lab_resource_platform.booking.controller;

import com.campus.lab_resource_platform.booking.dto.BookingResponse;
import com.campus.lab_resource_platform.booking.dto.WaitlistRequest;
import com.campus.lab_resource_platform.booking.dto.WaitlistResponse;
import com.campus.lab_resource_platform.booking.entity.WaitlistStatus;
import com.campus.lab_resource_platform.booking.service.WaitlistService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/waitlist")
public class WaitlistController {

    private final WaitlistService waitlistService;

    public WaitlistController(WaitlistService waitlistService) {
        this.waitlistService = waitlistService;
    }

    @PostMapping
    public ResponseEntity<WaitlistResponse> joinWaitlist(
            @Valid @RequestBody WaitlistRequest request,
            Authentication authentication
    ) {
        WaitlistResponse response = waitlistService.joinWaitlist(request, authentication.getName());
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @GetMapping("/my")
    public ResponseEntity<List<WaitlistResponse>> getMyWaitlist(
            @RequestParam(required = false) WaitlistStatus status,
            Authentication authentication) {
        List<WaitlistResponse> response = waitlistService.getMyWaitlist(authentication.getName(), status);
        return ResponseEntity.ok(response);
    }

    @GetMapping("/all")
    public ResponseEntity<List<WaitlistResponse>> getAllWaitlist(
            @RequestParam(required = false) Long collegeId,
            Authentication authentication
    ) {
        List<WaitlistResponse> response = waitlistService.getAllWaitlist(collegeId, authentication.getName());
        return ResponseEntity.ok(response);
    }

    @GetMapping("/equipment/{equipmentId}")
    public ResponseEntity<List<WaitlistResponse>> getEquipmentWaitlist(@PathVariable Long equipmentId) {
        List<WaitlistResponse> response = waitlistService.getEquipmentWaitlist(equipmentId);
        return ResponseEntity.ok(response);
    }

    @PostMapping("/{id}/accept")
    public ResponseEntity<BookingResponse> acceptOffer(
            @PathVariable Long id,
            @RequestBody(required = false) Map<String, String> body,
            Authentication authentication
    ) {
        String purpose = body != null ? body.get("purpose") : null;
        return ResponseEntity.ok(waitlistService.acceptOffer(id, purpose, authentication.getName()));
    }

    @PostMapping("/{id}/decline")
    public ResponseEntity<WaitlistResponse> declineOffer(
            @PathVariable Long id,
            Authentication authentication
    ) {
        return ResponseEntity.ok(waitlistService.declineOffer(id, authentication.getName()));
    }

    @PostMapping("/{id}/promote")
    public ResponseEntity<BookingResponse> promoteWaitlistEntry(
            @PathVariable Long id,
            Authentication authentication
    ) {
        BookingResponse response = waitlistService.promoteWaitlistEntry(id, authentication.getName());
        return ResponseEntity.ok(response);
    }

    @PostMapping("/{id}/cancel")
    public ResponseEntity<Void> cancelWaitlist(
            @PathVariable Long id,
            Authentication authentication
    ) {
        waitlistService.leaveWaitlist(id, authentication.getName());
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> leaveWaitlist(
            @PathVariable Long id,
            Authentication authentication
    ) {
        waitlistService.leaveWaitlist(id, authentication.getName());
        return ResponseEntity.noContent().build();
    }
}
