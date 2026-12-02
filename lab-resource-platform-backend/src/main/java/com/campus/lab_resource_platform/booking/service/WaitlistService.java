package com.campus.lab_resource_platform.booking.service;

import com.campus.lab_resource_platform.booking.dto.BookingResponse;
import com.campus.lab_resource_platform.booking.dto.WaitlistRequest;
import com.campus.lab_resource_platform.booking.dto.WaitlistResponse;
import com.campus.lab_resource_platform.booking.entity.Booking;
import com.campus.lab_resource_platform.booking.entity.BookingHistory;
import com.campus.lab_resource_platform.booking.entity.BookingStatus;
import com.campus.lab_resource_platform.booking.entity.WaitlistEntry;
import com.campus.lab_resource_platform.booking.entity.WaitlistStatus;
import com.campus.lab_resource_platform.booking.repository.BookingHistoryRepository;
import com.campus.lab_resource_platform.booking.repository.BookingRepository;
import com.campus.lab_resource_platform.booking.repository.WaitlistRepository;
import com.campus.lab_resource_platform.common.exception.BadRequestException;
import com.campus.lab_resource_platform.common.exception.BookingConflictException;
import com.campus.lab_resource_platform.common.exception.ForbiddenException;
import com.campus.lab_resource_platform.common.exception.ResourceNotFoundException;
import com.campus.lab_resource_platform.equipment.entity.Equipment;
import com.campus.lab_resource_platform.equipment.entity.EquipmentStatus;
import com.campus.lab_resource_platform.equipment.repository.EquipmentRepository;
import com.campus.lab_resource_platform.notification.service.NotificationService;
import com.campus.lab_resource_platform.user.entity.User;
import com.campus.lab_resource_platform.user.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.stream.Collectors;

@Service
public class WaitlistService {

    private static final Logger log = LoggerFactory.getLogger(WaitlistService.class);

    private final WaitlistRepository waitlistRepository;
    private final EquipmentRepository equipmentRepository;
    private final UserRepository userRepository;
    private final BookingRepository bookingRepository;
    private final BookingHistoryRepository bookingHistoryRepository;
    private final SharedOccupancyService occupancyService;
    private final NotificationService notificationService;

    @Value("${app.waitlist.offer-expiry-minutes:60}")
    private long offerExpiryMinutes = 60;

    public WaitlistService(
            WaitlistRepository waitlistRepository,
            EquipmentRepository equipmentRepository,
            UserRepository userRepository,
            BookingRepository bookingRepository,
            BookingHistoryRepository bookingHistoryRepository,
            SharedOccupancyService occupancyService,
            @Lazy NotificationService notificationService
    ) {
        this.waitlistRepository = waitlistRepository;
        this.equipmentRepository = equipmentRepository;
        this.userRepository = userRepository;
        this.bookingRepository = bookingRepository;
        this.bookingHistoryRepository = bookingHistoryRepository;
        this.occupancyService = occupancyService;
        this.notificationService = notificationService;
    }

    @Transactional
    public WaitlistResponse joinWaitlist(WaitlistRequest request, String userEmail) {
        User user = getUserByEmail(userEmail);

        if (request.getDesiredStartTime().isBefore(Instant.now())) {
            throw new BadRequestException("Desired start time must be in the future");
        }
        if (!request.getDesiredEndTime().isAfter(request.getDesiredStartTime())) {
            throw new BadRequestException("Desired end time must be after start time");
        }

        Equipment equipment = equipmentRepository.findById(request.getEquipmentId())
                .orElseThrow(() -> new ResourceNotFoundException("Equipment not found with ID: " + request.getEquipmentId()));

        if (equipment.getStatus() == EquipmentStatus.UNDER_MAINTENANCE
                || equipment.getStatus() == EquipmentStatus.OUT_OF_SERVICE
                || equipment.getStatus() == EquipmentStatus.RETIRED) {
            throw new BadRequestException("Equipment is currently not bookable: " + equipment.getStatus());
        }

        if (waitlistRepository.existsByEquipmentIdAndUserIdAndStatus(equipment.getId(), user.getId(), WaitlistStatus.WAITING)
                || waitlistRepository.existsByEquipmentIdAndUserIdAndStatus(equipment.getId(), user.getId(), WaitlistStatus.OFFERED)) {
            throw new BookingConflictException("You already have an active waitlist entry for this equipment");
        }

        WaitlistEntry entry = WaitlistEntry.builder()
                .equipment(equipment)
                .user(user)
                .desiredStartTime(request.getDesiredStartTime())
                .desiredEndTime(request.getDesiredEndTime())
                .purpose(request.getPurpose())
                .status(WaitlistStatus.WAITING)
                .priority(1)
                .build();

        WaitlistEntry saved = waitlistRepository.save(entry);
        long queuePos = waitlistRepository.calculateQueuePosition(equipment.getId(), saved.getPriority(), saved.getCreatedAt());

        log.info("User {} joined waitlist for equipment {} at position {}", user.getEmail(), equipment.getName(), queuePos);
        return WaitlistResponse.fromEntity(saved, queuePos);
    }

    @Transactional(readOnly = true)
    public List<WaitlistResponse> getMyWaitlist(String userEmail) {
        return getMyWaitlist(userEmail, null);
    }

    @Transactional(readOnly = true)
    public List<WaitlistResponse> getMyWaitlist(String userEmail, WaitlistStatus statusFilter) {
        User user = getUserByEmail(userEmail);
        List<WaitlistEntry> list = waitlistRepository.findByUserIdOrderByCreatedAtDesc(user.getId());

        return list.stream()
                .filter(w -> statusFilter == null || w.getStatus() == statusFilter)
                .map(w -> {
                    long queuePos = 0;
                    if (w.getStatus() == WaitlistStatus.WAITING) {
                        queuePos = waitlistRepository.calculateQueuePosition(
                                w.getEquipment().getId(), w.getPriority(), w.getCreatedAt());
                    }
                    return WaitlistResponse.fromEntity(w, queuePos);
                })
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<WaitlistResponse> getEquipmentWaitlist(Long equipmentId) {
        List<WaitlistEntry> list = waitlistRepository.findByEquipmentIdAndStatusOrderByPriorityAscCreatedAtAsc(
                equipmentId, WaitlistStatus.WAITING);

        long pos = 1;
        List<WaitlistResponse> results = new java.util.ArrayList<>();
        for (WaitlistEntry w : list) {
            results.add(WaitlistResponse.fromEntity(w, pos++));
        }
        return results;
    }

    @Transactional(readOnly = true)
    public List<WaitlistResponse> getAllWaitlist(Long collegeId, String userEmail) {
        User user = getUserByEmail(userEmail);
        List<WaitlistEntry> list;
        Long targetColId = collegeId;

        if (user.getRole() != User.Role.SYSTEM_ADMINISTRATOR) {
            targetColId = user.getCollegeId() != null ? user.getCollegeId() : user.getInstitutionId();
        }

        if (targetColId != null) {
            list = waitlistRepository.findByCollegeId(targetColId);
        } else {
            list = waitlistRepository.findAllByOrderByCreatedAtDesc();
        }

        return list.stream()
                .filter(w -> w.getStatus() == WaitlistStatus.WAITING || w.getStatus() == WaitlistStatus.OFFERED)
                .map(w -> {
                    long queuePos = w.getStatus() == WaitlistStatus.WAITING
                            ? waitlistRepository.calculateQueuePosition(
                                    w.getEquipment().getId(), w.getPriority(), w.getCreatedAt())
                            : 0L;
                    return WaitlistResponse.fromEntity(w, queuePos);
                })
                .collect(Collectors.toList());
    }

    @Transactional
    public BookingResponse acceptOffer(Long waitlistId, String purpose, String userEmail) {
        WaitlistEntry entry = waitlistRepository.findById(waitlistId)
                .orElseThrow(() -> new ResourceNotFoundException("Waitlist entry not found with ID: " + waitlistId));

        User user = getUserByEmail(userEmail);
        if (!entry.getUser().getId().equals(user.getId())) {
            throw new ForbiddenException("You can only accept your own waitlist offer");
        }
        if (entry.getStatus() != WaitlistStatus.OFFERED) {
            throw new BadRequestException("Waitlist entry is not in OFFERED status");
        }
        Instant now = Instant.now();
        if (entry.getOfferExpiresAt() != null && entry.getOfferExpiresAt().isBefore(now)) {
            entry.setStatus(WaitlistStatus.EXPIRED);
            waitlistRepository.save(entry);
            throw new BadRequestException("Waitlist offer has expired");
        }
        if (purpose == null || purpose.isBlank()) {
            throw new BadRequestException("Booking purpose is required to accept a waitlist offer");
        }
        if (purpose.trim().length() > 500) {
            throw new BadRequestException("Booking purpose must not exceed 500 characters");
        }

        Equipment equipment = entry.getEquipment();
        if (occupancyService.isSlotOccupied(
                equipment.getId(), entry.getDesiredStartTime(), entry.getDesiredEndTime(), null, entry.getId())) {
            throw new BookingConflictException("Time slot is no longer available");
        }

        BookingStatus initialStatus = Boolean.TRUE.equals(equipment.getRequiresApproval())
                ? BookingStatus.PENDING_APPROVAL
                : BookingStatus.CONFIRMED;

        Booking booking = Booking.builder()
                .equipment(equipment)
                .user(user)
                .startTime(entry.getDesiredStartTime())
                .endTime(entry.getDesiredEndTime())
                .purpose(purpose.trim())
                .status(initialStatus)
                .build();

        Booking saved = bookingRepository.save(booking);

        bookingHistoryRepository.save(BookingHistory.builder()
                .booking(saved)
                .previousStatus(null)
                .newStatus(initialStatus)
                .changedBy(user)
                .remarks("Created from waitlist offer")
                .build());

        entry.setStatus(WaitlistStatus.ACCEPTED);
        entry.setConvertedBookingId(saved.getId());
        entry.setPurpose(purpose.trim());
        waitlistRepository.save(entry);

        log.info("User {} accepted waitlist offer #{} -> Booking #{}", user.getEmail(), waitlistId, saved.getId());
        return BookingResponse.fromEntity(saved);
    }

    @Transactional
    public WaitlistResponse declineOffer(Long waitlistId, String userEmail) {
        WaitlistEntry entry = waitlistRepository.findById(waitlistId)
                .orElseThrow(() -> new ResourceNotFoundException("Waitlist entry not found with ID: " + waitlistId));

        User user = getUserByEmail(userEmail);
        if (!entry.getUser().getId().equals(user.getId())) {
            throw new ForbiddenException("You can only decline your own waitlist offer");
        }
        if (entry.getStatus() != WaitlistStatus.OFFERED) {
            throw new BadRequestException("Only OFFERED waitlist entries can be declined");
        }

        entry.setStatus(WaitlistStatus.DECLINED);
        WaitlistEntry saved = waitlistRepository.save(entry);

        if (entry.getEquipment() != null) {
            checkAndPromoteWaitlistedCandidate(
                    entry.getEquipment().getId(), entry.getDesiredStartTime(), entry.getDesiredEndTime());
        }

        return WaitlistResponse.fromEntity(saved, 0L);
    }

    @Transactional
    public BookingResponse promoteWaitlistEntry(Long waitlistId, String approverEmail) {
        WaitlistEntry entry = waitlistRepository.findById(waitlistId)
                .orElseThrow(() -> new ResourceNotFoundException("Waitlist entry not found with ID: " + waitlistId));

        User approver = getUserByEmail(approverEmail);

        Booking booking = Booking.builder()
                .equipment(entry.getEquipment())
                .user(entry.getUser())
                .startTime(entry.getDesiredStartTime())
                .endTime(entry.getDesiredEndTime())
                .purpose("[Waitlist Promoted] " + (entry.getPurpose() != null ? entry.getPurpose() : ""))
                .status(BookingStatus.CONFIRMED)
                .approver(approver)
                .approvedAt(Instant.now())
                .build();

        Booking saved = bookingRepository.save(booking);

        entry.setStatus(WaitlistStatus.CONVERTED);
        entry.setConvertedBookingId(saved.getId());
        entry.setNotifiedAt(Instant.now());
        waitlistRepository.save(entry);

        if (notificationService != null && entry.getUser() != null) {
            try {
                notificationService.createNotification(
                        entry.getUser().getId(),
                        "WAITLIST_OFFER",
                        "Waitlist Slot Confirmed",
                        "Your waitlist entry for " + (entry.getEquipment() != null ? entry.getEquipment().getName() : "equipment")
                                + " has been promoted to a confirmed booking.",
                        "BOOKING",
                        saved.getId()
                );
            } catch (Exception ignored) {}
        }

        log.info("Manager {} manually promoted waitlist entry #{} to Booking #{}", approver.getEmail(), waitlistId, saved.getId());
        return BookingResponse.fromEntity(saved);
    }

    @Transactional
    public void leaveWaitlist(Long id, String userEmail) {
        WaitlistEntry entry = waitlistRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Waitlist entry not found with ID: " + id));

        User user = getUserByEmail(userEmail);
        boolean isOwner = entry.getUser().getId().equals(user.getId());
        boolean isManager = user.getRole() == User.Role.SYSTEM_ADMINISTRATOR
                || user.getRole() == User.Role.LAB_MANAGER
                || user.getRole() == User.Role.DEPARTMENT_HEAD
                || user.getRole() == User.Role.INSTITUTION_ADMINISTRATOR;

        if (!isOwner && !isManager) {
            throw new ForbiddenException("You cannot cancel another user's waitlist entry");
        }

        boolean wasOffered = entry.getStatus() == WaitlistStatus.OFFERED;
        if (isManager && !isOwner) {
            waitlistRepository.delete(entry);
            log.info("Waitlist entry #{} deleted by manager {}", id, user.getEmail());
        } else {
            entry.setStatus(WaitlistStatus.CANCELLED);
            waitlistRepository.save(entry);
            log.info("Waitlist entry #{} cancelled by user {}", id, user.getEmail());
        }

        if (wasOffered && entry.getEquipment() != null) {
            checkAndPromoteWaitlistedCandidate(
                    entry.getEquipment().getId(), entry.getDesiredStartTime(), entry.getDesiredEndTime());
        }
    }

    /**
     * Offer released slot to the first eligible waiting candidate (FIFO) with configurable expiry.
     */
    @Transactional
    public void checkAndPromoteWaitlistedCandidate(Long equipmentId, Instant freedStart, Instant freedEnd) {
        try {
            Instant now = Instant.now();
            List<WaitlistEntry> candidates = waitlistRepository.findEligibleWaitlistCandidates(equipmentId, freedStart, freedEnd);
            for (WaitlistEntry candidate : candidates) {
                if (candidate.getDesiredStartTime().isBefore(now)) {
                    continue;
                }
                if (occupancyService.isSlotOccupied(
                        equipmentId, candidate.getDesiredStartTime(), candidate.getDesiredEndTime(), null, null)) {
                    continue;
                }

                Instant sixtyMinutesLater = now.plus(offerExpiryMinutes, ChronoUnit.MINUTES);
                Instant expiresAt = sixtyMinutesLater.isBefore(candidate.getDesiredStartTime())
                        ? sixtyMinutesLater
                        : candidate.getDesiredStartTime();

                candidate.setStatus(WaitlistStatus.OFFERED);
                candidate.setNotifiedAt(now);
                candidate.setOfferExpiresAt(expiresAt);
                waitlistRepository.save(candidate);

                if (notificationService != null && candidate.getUser() != null) {
                    try {
                        notificationService.createNotification(
                                candidate.getUser().getId(),
                                "WAITLIST_OFFER",
                                "Waitlist Slot Offered",
                                "A slot is now available for "
                                        + (candidate.getEquipment() != null ? candidate.getEquipment().getName() : "equipment")
                                        + ". Accept the offer before it expires.",
                                "WAITLIST",
                                candidate.getId()
                        );
                    } catch (Exception ignored) {}
                }

                log.info("Offered waitlist slot #{} to user {} (expires at {})",
                        candidate.getId(), candidate.getUser().getEmail(), expiresAt);
                return;
            }
        } catch (Exception e) {
            log.error("Failed to offer waitlist candidate for equipment #{}: {}", equipmentId, e.getMessage(), e);
        }
    }

    @Scheduled(fixedRate = 60000)
    @Transactional
    public void expireStaleWaitlistEntries() {
        Instant now = Instant.now();

        List<WaitlistEntry> expiredOffers = waitlistRepository.findByStatusAndOfferExpiresAtBefore(WaitlistStatus.OFFERED, now);
        for (WaitlistEntry offered : expiredOffers) {
            offered.setStatus(WaitlistStatus.EXPIRED);
            waitlistRepository.save(offered);
            if (offered.getEquipment() != null) {
                checkAndPromoteWaitlistedCandidate(
                        offered.getEquipment().getId(), offered.getDesiredStartTime(), offered.getDesiredEndTime());
            }
        }

        List<WaitlistEntry> pastWaiting = waitlistRepository.findByStatusAndDesiredStartTimeBefore(WaitlistStatus.WAITING, now);
        for (WaitlistEntry waiting : pastWaiting) {
            waiting.setStatus(WaitlistStatus.EXPIRED);
            waitlistRepository.save(waiting);
        }
    }

    private User getUserByEmail(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + email));
    }
}
