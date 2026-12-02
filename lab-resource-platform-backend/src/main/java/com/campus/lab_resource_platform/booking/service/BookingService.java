package com.campus.lab_resource_platform.booking.service;

import com.campus.lab_resource_platform.booking.dto.AvailabilitySlotResponse;
import com.campus.lab_resource_platform.booking.dto.BookingHistoryResponse;
import com.campus.lab_resource_platform.booking.dto.BookingRequest;
import com.campus.lab_resource_platform.booking.dto.BookingResponse;
import com.campus.lab_resource_platform.booking.dto.RecurringBookingRequest;
import com.campus.lab_resource_platform.booking.dto.RecurringBookingResponse;
import com.campus.lab_resource_platform.booking.entity.Booking;
import com.campus.lab_resource_platform.booking.entity.BookingHistory;
import com.campus.lab_resource_platform.booking.entity.BookingStatus;
import com.campus.lab_resource_platform.booking.repository.BookingHistoryRepository;
import com.campus.lab_resource_platform.booking.repository.BookingRepository;
import com.campus.lab_resource_platform.common.exception.BadRequestException;
import com.campus.lab_resource_platform.common.exception.BookingConflictException;
import com.campus.lab_resource_platform.common.exception.ForbiddenException;
import com.campus.lab_resource_platform.common.exception.ResourceNotFoundException;
import com.campus.lab_resource_platform.equipment.entity.Equipment;
import com.campus.lab_resource_platform.equipment.entity.EquipmentStatus;
import com.campus.lab_resource_platform.equipment.repository.EquipmentRepository;
import com.campus.lab_resource_platform.notification.service.NotificationService;
import com.campus.lab_resource_platform.sharing.event.ReleasedTimeEvent;
import com.campus.lab_resource_platform.user.entity.User;
import com.campus.lab_resource_platform.user.repository.UserRepository;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Lazy;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
public class BookingService {

    private static final ZoneId IST_ZONE = ZoneId.of("Asia/Kolkata");
    private static final List<BookingStatus> BLOCKING_STATUSES = List.of(
            BookingStatus.PENDING_APPROVAL,
            BookingStatus.CONFIRMED,
            BookingStatus.IN_USE
    );

    private final BookingRepository bookingRepository;
    private final BookingHistoryRepository bookingHistoryRepository;
    private final EquipmentRepository equipmentRepository;
    private final UserRepository userRepository;
    private final WaitlistService waitlistService;
    private final ExternalAccessValidator accessValidator;
    private final SharedOccupancyService occupancyService;
    private final ApplicationEventPublisher eventPublisher;
    private final NotificationService notificationService;

    public BookingService(
            BookingRepository bookingRepository,
            BookingHistoryRepository bookingHistoryRepository,
            EquipmentRepository equipmentRepository,
            UserRepository userRepository,
            @Lazy WaitlistService waitlistService,
            ExternalAccessValidator accessValidator,
            SharedOccupancyService occupancyService,
            ApplicationEventPublisher eventPublisher,
            @Lazy NotificationService notificationService) {
        this.bookingRepository = bookingRepository;
        this.bookingHistoryRepository = bookingHistoryRepository;
        this.equipmentRepository = equipmentRepository;
        this.userRepository = userRepository;
        this.waitlistService = waitlistService;
        this.accessValidator = accessValidator;
        this.occupancyService = occupancyService;
        this.eventPublisher = eventPublisher;
        this.notificationService = notificationService;
    }

    @Transactional
    public synchronized BookingResponse createBooking(BookingRequest request, String userEmail) {
        User user = getUserByEmail(userEmail);
        validateTimeRange(request.getStartTime(), request.getEndTime());

        Equipment equipment = equipmentRepository.findByIdWithLock(request.getEquipmentId())
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Equipment not found with ID: " + request.getEquipmentId()));
        if (equipment.getStatus() != EquipmentStatus.AVAILABLE) {
            throw new BadRequestException("Equipment is not available for booking. Status: " + equipment.getStatus());
        }

        long requestedMinutes = Duration.between(request.getStartTime(), request.getEndTime()).toMinutes();
        if (equipment.getMaxBookingHours() > 0
                && requestedMinutes > equipment.getMaxBookingHours() * 60L) {
            throw new BadRequestException(
                    "Booking duration exceeds the maximum allowed limit of "
                            + equipment.getMaxBookingHours() + " hours");
        }
        if (occupancyService.isSlotOccupied(
                equipment.getId(), request.getStartTime(), request.getEndTime(), null)) {
            throw new BookingConflictException("The requested slot overlaps with an active booking or hold");
        }

        ExternalAccessValidator.ValidationResult access =
                accessValidator.validate(equipment, user, request.getStartTime(), request.getEndTime());
        BookingStatus status = BookingStatus.PENDING_APPROVAL;
        Booking booking = Booking.builder()
                .equipment(equipment)
                .user(user)
                .startTime(request.getStartTime())
                .endTime(request.getEndTime())
                .purpose(request.getPurpose())
                .status(status)
                .external(access.isExternal())
                .sharingAgreementId(access.getSharingAgreementId())
                .feePerHour(access.getFeePerHour())
                .estimatedFee(access.getEstimatedFee())
                .isRecurring(false)
                .build();
        Booking saved = bookingRepository.save(booking);
        recordHistory(saved, null, status, user,
                status == BookingStatus.PENDING_APPROVAL ? "Booking created, pending approval" : "Booking created");
        return toResponse(saved);
    }

    @Transactional
    public BookingResponse createBooking(BookingRequest request) {
        return createBooking(request, getAuthenticatedUser().getEmail());
    }

    @Transactional
    public RecurringBookingResponse createRecurringBooking(RecurringBookingRequest request, String userEmail) {
        User user = getUserByEmail(userEmail);
        validateTimeRange(request.getStartTime(), request.getEndTime());

        Equipment equipment = equipmentRepository.findByIdWithLock(request.getEquipmentId())
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Equipment not found with ID: " + request.getEquipmentId()));
        if (equipment.getStatus() != EquipmentStatus.AVAILABLE) {
            throw new BadRequestException("Equipment is not available for booking. Status: " + equipment.getStatus());
        }
        long requestedMinutes = Duration.between(request.getStartTime(), request.getEndTime()).toMinutes();
        if (equipment.getMaxBookingHours() > 0
                && requestedMinutes > equipment.getMaxBookingHours() * 60L) {
            throw new BadRequestException(
                    "Booking duration exceeds the maximum allowed limit of "
                            + equipment.getMaxBookingHours() + " hours");
        }

        int occurrences = request.getOccurrences() != null && request.getOccurrences() > 0
                ? Math.min(request.getOccurrences(), 16)
                : 4;
        String recurrenceType = request.getRecurrenceType() != null
                && request.getRecurrenceType().equalsIgnoreCase("DAILY") ? "DAILY" : "WEEKLY";
        String recurrenceGroupId = UUID.randomUUID().toString();
        Duration slotLength = Duration.between(request.getStartTime(), request.getEndTime());
        List<BookingResponse> successful = new ArrayList<>();
        List<RecurringBookingResponse.RecurringConflictDto> conflicts = new ArrayList<>();

        for (int i = 0; i < occurrences; i++) {
            Instant occurrenceStart = recurrenceType.equals("DAILY")
                    ? request.getStartTime().plus(i, ChronoUnit.DAYS)
                    : request.getStartTime().plus(i * 7L, ChronoUnit.DAYS);
            Instant occurrenceEnd = occurrenceStart.plus(slotLength);
            if (occupancyService.isSlotOccupied(
                    equipment.getId(), occurrenceStart, occurrenceEnd, null)) {
                conflicts.add(RecurringBookingResponse.RecurringConflictDto.builder()
                        .occurrenceIndex(i + 1)
                        .requestedStart(occurrenceStart)
                        .requestedEnd(occurrenceEnd)
                        .conflictReason("Slot already reserved by another booking")
                        .build());
                continue;
            }

            ExternalAccessValidator.ValidationResult access =
                    accessValidator.validate(equipment, user, occurrenceStart, occurrenceEnd);
            BookingStatus status = BookingStatus.PENDING_APPROVAL;
            Booking booking = Booking.builder()
                    .equipment(equipment)
                    .user(user)
                    .startTime(occurrenceStart)
                    .endTime(occurrenceEnd)
                    .purpose((request.getPurpose() != null ? request.getPurpose() : "Recurring Session")
                            + " (Session #" + (i + 1) + ")")
                    .status(status)
                    .external(access.isExternal())
                    .sharingAgreementId(access.getSharingAgreementId())
                    .feePerHour(access.getFeePerHour())
                    .estimatedFee(access.getEstimatedFee())
                    .isRecurring(true)
                    .recurrenceGroupId(recurrenceGroupId)
                    .recurrenceType(recurrenceType)
                    .build();
            Booking saved = bookingRepository.save(booking);
            recordHistory(saved, null, status, user,
                    "Recurring booking session #" + (i + 1) + " created");
            successful.add(toResponse(saved));
        }

        return RecurringBookingResponse.builder()
                .recurrenceGroupId(recurrenceGroupId)
                .recurrenceType(recurrenceType)
                .totalRequested(occurrences)
                .totalBooked(successful.size())
                .totalConflicted(conflicts.size())
                .successfulBookings(successful)
                .conflicts(conflicts)
                .build();
    }

    @Transactional(readOnly = true)
    public java.util.Map<String, Object> previewRecurringBooking(RecurringBookingRequest request, String userEmail) {
        getUserByEmail(userEmail);
        validateTimeRange(request.getStartTime(), request.getEndTime());

        Equipment equipment = equipmentRepository.findById(request.getEquipmentId())
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Equipment not found with ID: " + request.getEquipmentId()));

        int occurrences = request.getOccurrences() != null && request.getOccurrences() > 0
                ? Math.min(request.getOccurrences(), 52)
                : 4;
        String recurrenceType = request.getRecurrenceType() != null
                && request.getRecurrenceType().equalsIgnoreCase("DAILY") ? "DAILY" : "WEEKLY";

        Duration slotLength = Duration.between(request.getStartTime(), request.getEndTime());
        List<java.util.Map<String, Object>> previewItems = new ArrayList<>();
        int availableCount = 0;
        int conflictCount = 0;

        for (int i = 0; i < occurrences; i++) {
            Instant occurrenceStart = recurrenceType.equals("DAILY")
                    ? request.getStartTime().plus(i, ChronoUnit.DAYS)
                    : request.getStartTime().plus(i * 7L, ChronoUnit.DAYS);
            Instant occurrenceEnd = occurrenceStart.plus(slotLength);

            boolean available = true;
            String conflictReason = null;

            if (equipment.getStatus() != EquipmentStatus.AVAILABLE) {
                available = false;
                conflictReason = "Equipment status is " + equipment.getStatus();
            } else if (occupancyService.isSlotOccupied(equipment.getId(), occurrenceStart, occurrenceEnd, null)) {
                available = false;
                conflictReason = "Slot already booked or held";
            }

            if (available) {
                availableCount++;
            } else {
                conflictCount++;
            }

            java.util.Map<String, Object> item = new java.util.LinkedHashMap<>();
            item.put("occurrenceIndex", i + 1);
            item.put("startTime", occurrenceStart);
            item.put("endTime", occurrenceEnd);
            item.put("available", available);
            item.put("conflictReason", conflictReason);
            previewItems.add(item);
        }

        java.util.Map<String, Object> res = new java.util.LinkedHashMap<>();
        res.put("equipmentId", equipment.getId());
        res.put("equipmentName", equipment.getName());
        res.put("recurrenceType", recurrenceType);
        res.put("timeZone", IST_ZONE.getId());
        res.put("totalRequested", occurrences);
        res.put("availableCount", availableCount);
        res.put("conflictCount", conflictCount);
        res.put("hasConflicts", conflictCount > 0);
        res.put("occurrences", previewItems);
        return res;
    }

    @Transactional
    public java.util.Map<String, Object> approveRecurringSeries(String recurrenceGroupId, String approverEmail) {
        User approver = getUserByEmail(approverEmail);
        List<Booking> series = bookingRepository.findByRecurrenceGroupId(recurrenceGroupId);
        if (series.isEmpty()) {
            throw new ResourceNotFoundException("No recurring bookings found for group: " + recurrenceGroupId);
        }

        int approvedCount = 0;
        int skippedCount = 0;
        List<BookingResponse> updated = new ArrayList<>();
        Instant now = Instant.now();

        for (Booking booking : series) {
            if (!isAuthorizedManager(approver, booking.getEquipment())) {
                throw new ForbiddenException("You are not authorized to approve bookings in this series");
            }
            if (booking.getStatus() == BookingStatus.PENDING_APPROVAL
                    && booking.getStartTime() != null && booking.getStartTime().isAfter(now)) {
                BookingStatus prev = booking.getStatus();
                booking.setStatus(BookingStatus.CONFIRMED);
                booking.setApprover(approver);
                booking.setApprovedAt(now);
                Booking saved = bookingRepository.save(booking);
                recordHistory(saved, prev, BookingStatus.CONFIRMED, approver, "Recurring series approved");
                updated.add(toResponse(saved));
                approvedCount++;
            } else {
                skippedCount++;
            }
        }

        return java.util.Map.of(
                "recurrenceGroupId", recurrenceGroupId,
                "approvedCount", approvedCount,
                "skippedCount", skippedCount,
                "bookings", updated
        );
    }

    @Transactional
    public java.util.Map<String, Object> rejectRecurringSeries(String recurrenceGroupId, String reason, String approverEmail) {
        if (reason == null || reason.isBlank()) {
            throw new BadRequestException("Rejection reason is required");
        }
        User approver = getUserByEmail(approverEmail);
        List<Booking> series = bookingRepository.findByRecurrenceGroupId(recurrenceGroupId);
        if (series.isEmpty()) {
            throw new ResourceNotFoundException("No recurring bookings found for group: " + recurrenceGroupId);
        }

        int rejectedCount = 0;
        int skippedCount = 0;
        List<BookingResponse> updated = new ArrayList<>();
        Instant now = Instant.now();

        for (Booking booking : series) {
            if (!isAuthorizedManager(approver, booking.getEquipment())) {
                throw new ForbiddenException("You are not authorized to reject bookings in this series");
            }
            if (booking.getStatus() == BookingStatus.PENDING_APPROVAL
                    && booking.getStartTime() != null && booking.getStartTime().isAfter(now)) {
                BookingStatus prev = booking.getStatus();
                booking.setStatus(BookingStatus.CANCELLED);
                booking.setApprover(approver);
                booking.setApprovedAt(now);
                booking.setCancelledAt(now);
                booking.setRejectionReason(reason.trim());
                booking.setCancellationReason(reason.trim());
                Booking saved = bookingRepository.save(booking);
                recordHistory(saved, prev, BookingStatus.CANCELLED, approver, "Recurring series rejected: " + reason.trim());
                releaseSlot(saved);
                updated.add(toResponse(saved));
                rejectedCount++;
            } else {
                skippedCount++;
            }
        }

        return java.util.Map.of(
                "recurrenceGroupId", recurrenceGroupId,
                "rejectedCount", rejectedCount,
                "skippedCount", skippedCount,
                "bookings", updated
        );
    }

    @Transactional(readOnly = true)
    public Page<java.util.Map<String, Object>> getPendingApprovals(
            Long equipmentId, Instant startDate, Instant endDate, String userEmail, Pageable pageable) {
        User user = getUserByEmail(userEmail);
        if (user.getRole() != User.Role.LAB_MANAGER
                && user.getRole() != User.Role.INSTITUTION_ADMINISTRATOR
                && user.getRole() != User.Role.SYSTEM_ADMINISTRATOR) {
            throw new ForbiddenException("Only Lab Managers or Institution/System Administrators can access pending approvals");
        }

        Long userInstId = user.getInstitutionId() != null ? user.getInstitutionId() : user.getCollegeId();
        boolean isSysAdmin = user.getRole() == User.Role.SYSTEM_ADMINISTRATOR;

        List<Booking> all = bookingRepository.findAll(org.springframework.data.domain.Sort.by("startTime").ascending());
        List<Booking> filtered = all.stream()
                .filter(b -> b.getStatus() == BookingStatus.PENDING_APPROVAL)
                .filter(b -> {
                    if (isSysAdmin) return true;
                    if (b.getEquipment() == null || userInstId == null) return false;
                    Long eqInst = b.getEquipment().getInstitutionId() != null
                            ? b.getEquipment().getInstitutionId()
                            : b.getEquipment().getCollegeId();
                    return userInstId.equals(eqInst);
                })
                .filter(b -> equipmentId == null || (b.getEquipment() != null && equipmentId.equals(b.getEquipment().getId())))
                .filter(b -> startDate == null || (b.getStartTime() != null && !b.getStartTime().isBefore(startDate)))
                .filter(b -> endDate == null || (b.getEndTime() != null && !b.getEndTime().isAfter(endDate)))
                .toList();

        java.util.Map<String, Long> groupCounts = filtered.stream()
                .filter(b -> b.getRecurrenceGroupId() != null)
                .collect(java.util.stream.Collectors.groupingBy(Booking::getRecurrenceGroupId, java.util.stream.Collectors.counting()));

        int start = (int) pageable.getOffset();
        int end = Math.min(start + pageable.getPageSize(), filtered.size());
        List<Booking> slice = start < filtered.size() ? filtered.subList(start, end) : List.of();

        List<java.util.Map<String, Object>> dtos = slice.stream().map(b -> {
            java.util.Map<String, Object> row = new java.util.LinkedHashMap<>();
            row.put("bookingId", b.getId());
            row.put("equipmentId", b.getEquipment() != null ? b.getEquipment().getId() : null);
            row.put("equipmentName", b.getEquipment() != null ? b.getEquipment().getName() : null);
            row.put("assetTag", b.getEquipment() != null ? b.getEquipment().getAssetTag() : null);
            row.put("startTime", b.getStartTime());
            row.put("endTime", b.getEndTime());
            row.put("purpose", b.getPurpose());
            row.put("requesterName", b.getUser() != null ? b.getUser().getFullName() : null);
            row.put("recurrenceId", b.getRecurrenceGroupId());
            row.put("isRecurring", Boolean.TRUE.equals(b.getIsRecurring()));
            row.put("occurrenceCount", b.getRecurrenceGroupId() != null ? groupCounts.getOrDefault(b.getRecurrenceGroupId(), 1L) : 1L);
            return row;
        }).toList();

        return new org.springframework.data.domain.PageImpl<>(dtos, pageable, filtered.size());
    }

    @Transactional(readOnly = true)
    public List<BookingResponse> getRecurringSeries(String recurrenceGroupId, String userEmail) {
        User user = getUserByEmail(userEmail);
        List<Booking> series = bookingRepository.findByRecurrenceGroupId(recurrenceGroupId);
        if (series.stream().anyMatch(booking -> !isOwnerOrManager(user, booking))) {
            throw new ForbiddenException("You are not authorized to view this recurring series");
        }
        return series.stream().map(this::toResponse).toList();
    }

    @Transactional
    public List<BookingResponse> cancelRecurringSeries(
            String recurrenceGroupId, String reason, String currentUserEmail) {
        User user = getUserByEmail(currentUserEmail);
        List<Booking> series = bookingRepository.findByRecurrenceGroupId(recurrenceGroupId);
        if (series.isEmpty()) {
            throw new ResourceNotFoundException("No recurring bookings found for group: " + recurrenceGroupId);
        }
        List<BookingResponse> cancelled = new ArrayList<>();
        for (Booking booking : series) {
            if (!isOwnerOrManager(user, booking)) {
                throw new ForbiddenException("You are not authorized to cancel this recurring series");
            }
            if (booking.getStatus() != BookingStatus.PENDING_APPROVAL
                    && booking.getStatus() != BookingStatus.CONFIRMED) {
                continue;
            }
            BookingStatus previousStatus = booking.getStatus();
            booking.setStatus(BookingStatus.CANCELLED);
            booking.setCancelledAt(Instant.now());
            booking.setCancellationReason(reason != null ? reason : "Recurring series cancelled");
            Booking saved = bookingRepository.save(booking);
            recordHistory(saved, previousStatus, BookingStatus.CANCELLED, user,
                    "Recurring series cancellation: " + reason);
            releaseSlot(saved);
            cancelled.add(toResponse(saved));
        }
        return cancelled;
    }

    @Transactional(readOnly = true)
    public Page<BookingResponse> getMyBookings(
            String userEmail, BookingStatus status, Pageable pageable) {
        User user = getUserByEmail(userEmail);
        Page<Booking> bookings = status == null
                ? bookingRepository.findByUserId(user.getId(), pageable)
                : bookingRepository.findByUserIdAndStatus(user.getId(), status, pageable);
        return bookings.map(this::toResponse);
    }

    @Transactional(readOnly = true)
    public Page<BookingResponse> getMyBookings(Pageable pageable) {
        User user = getAuthenticatedUser();
        return bookingRepository.findByUserIdOrderByStartTimeDesc(user.getId(), pageable)
                .map(this::toResponse);
    }

    @Transactional(readOnly = true)
    public BookingResponse getBookingById(Long id, String currentUserEmail) {
        Booking booking = getBookingEntity(id);
        User user = getUserByEmail(currentUserEmail);
        if (!isOwnerOrManager(user, booking)) {
            throw new ForbiddenException("You are not authorized to view this booking");
        }
        return toResponse(booking);
    }

    @Transactional(readOnly = true)
    public BookingResponse getBookingById(Long id) {
        return getBookingById(id, getAuthenticatedUser().getEmail());
    }

    @Transactional
    public BookingResponse cancelBooking(Long id, String reason, String currentUserEmail) {
        Booking booking = getBookingEntity(id);
        User user = getUserByEmail(currentUserEmail);
        if (!isOwnerOrManager(user, booking)) {
            throw new ForbiddenException("You are not authorized to cancel this booking");
        }
        if (booking.getStatus() == BookingStatus.CANCELLED
                || booking.getStatus() == BookingStatus.COMPLETED
                || booking.getStatus() == BookingStatus.IN_USE) {
            throw new BadRequestException("Cannot cancel a booking that is " + booking.getStatus());
        }

        BookingStatus previousStatus = booking.getStatus();
        booking.setStatus(BookingStatus.CANCELLED);
        booking.setCancelledAt(Instant.now());
        booking.setCancellationReason(reason != null ? reason : "Cancelled by user");
        Booking saved = bookingRepository.save(booking);
        recordHistory(saved, previousStatus, BookingStatus.CANCELLED, user, "Booking cancelled: " + reason);
        releaseSlot(saved);

        if (notificationService != null && saved.getUser() != null) {
            try {
                notificationService.createNotification(
                        saved.getUser().getId(),
                        "BOOKING_CANCELLED",
                        "Booking Cancelled",
                        "Your booking for " + (saved.getEquipment() != null ? saved.getEquipment().getName() : "equipment")
                                + " was cancelled: " + (reason != null ? reason : "Cancelled"),
                        "BOOKING",
                        saved.getId()
                );
            } catch (Exception ignored) {}
        }

        return toResponse(saved);
    }

    @Transactional
    public BookingResponse cancelBooking(Long id, String reason) {
        return cancelBooking(id, reason, getAuthenticatedUser().getEmail());
    }

    @Transactional
    public BookingResponse approveBooking(Long id, String approverEmail) {
        Booking booking = getBookingEntity(id);
        User approver = getUserByEmail(approverEmail);
        if (!isAuthorizedManager(approver, booking.getEquipment())) {
            throw new ForbiddenException("You are not authorized to approve bookings for this equipment");
        }
        if (booking.getStatus() != BookingStatus.PENDING_APPROVAL) {
            throw new BadRequestException("Only pending bookings can be approved");
        }

        BookingStatus previousStatus = booking.getStatus();
        booking.setStatus(BookingStatus.CONFIRMED);
        booking.setApprover(approver);
        booking.setApprovedAt(Instant.now());
        Booking saved = bookingRepository.save(booking);
        recordHistory(saved, previousStatus, BookingStatus.CONFIRMED, approver, "Approved by manager");

        if (notificationService != null && saved.getUser() != null) {
            try {
                notificationService.createNotification(
                        saved.getUser().getId(),
                        "BOOKING_CONFIRMED",
                        "Booking Confirmed",
                        "Your booking for " + (saved.getEquipment() != null ? saved.getEquipment().getName() : "equipment")
                                + " has been confirmed.",
                        "BOOKING",
                        saved.getId()
                );
            } catch (Exception ignored) {}
        }

        return toResponse(saved);
    }

    @Transactional
    public BookingResponse rejectBooking(Long id, String reason, String approverEmail) {
        Booking booking = getBookingEntity(id);
        User approver = getUserByEmail(approverEmail);
        if (!isAuthorizedManager(approver, booking.getEquipment())) {
            throw new ForbiddenException("You are not authorized to reject bookings for this equipment");
        }
        if (booking.getStatus() != BookingStatus.PENDING_APPROVAL) {
            throw new BadRequestException("Only pending bookings can be rejected");
        }

        BookingStatus previousStatus = booking.getStatus();
        booking.setStatus(BookingStatus.CANCELLED);
        booking.setApprover(approver);
        booking.setRejectionReason(reason);
        booking.setApprovedAt(Instant.now());
        booking.setCancelledAt(Instant.now());
        booking.setCancellationReason(reason);
        Booking saved = bookingRepository.save(booking);
        recordHistory(saved, previousStatus, BookingStatus.CANCELLED, approver, "Rejected by manager: " + reason);
        releaseSlot(saved);

        if (notificationService != null && saved.getUser() != null) {
            try {
                notificationService.createNotification(
                        saved.getUser().getId(),
                        "BOOKING_REJECTED",
                        "Booking Rejected",
                        "Your booking for " + (saved.getEquipment() != null ? saved.getEquipment().getName() : "equipment")
                                + " was rejected: " + (reason != null ? reason : "No reason provided"),
                        "BOOKING",
                        saved.getId()
                );
            } catch (Exception ignored) {}
        }

        return toResponse(saved);
    }

    @Transactional(readOnly = true)
    public List<BookingHistoryResponse> getBookingHistory(Long id, String currentUserEmail) {
        Booking booking = getBookingEntity(id);
        User user = getUserByEmail(currentUserEmail);
        if (!isOwnerOrManager(user, booking)) {
            throw new ForbiddenException("You are not authorized to view this booking's history");
        }
        return bookingHistoryRepository.findByBookingIdOrderByTimestampAsc(id)
                .stream()
                .map(BookingHistoryResponse::fromEntity)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<AvailabilitySlotResponse> getEquipmentAvailability(
            Long equipmentId, Instant startDate, Instant endDate) {
        if (!equipmentRepository.existsById(equipmentId)) {
            throw new ResourceNotFoundException("Equipment not found with ID: " + equipmentId);
        }
        if (startDate == null || endDate == null || !endDate.isAfter(startDate)) {
            throw new BadRequestException("Start date and end date are required, and end date must be after start date");
        }
        List<AvailabilitySlotResponse> result = new ArrayList<>();
        bookingRepository.findOccupiedSlots(equipmentId, startDate, endDate, BLOCKING_STATUSES)
                .forEach(booking -> result.add(AvailabilitySlotResponse.builder()
                        .startTime(booking.getStartTime())
                        .endTime(booking.getEndTime())
                        .status(booking.getStatus())
                        .slotType("BOOKING")
                        .build()));

        occupancyService.getOccupiedSlots(
                        equipmentId,
                        java.time.LocalDateTime.ofInstant(startDate, IST_ZONE),
                        java.time.LocalDateTime.ofInstant(endDate, IST_ZONE))
                .stream()
                .filter(slot -> "HOLD".equals(slot.getSlotType()))
                .forEach(hold -> result.add(AvailabilitySlotResponse.builder()
                        .startTime(hold.getStartTime().atZone(IST_ZONE).toInstant())
                        .endTime(hold.getEndTime().atZone(IST_ZONE).toInstant())
                        .status(BookingStatus.PENDING_APPROVAL)
                        .slotType("HELD")
                        .build()));

        return result;
    }

    public BookingResponse toResponse(Booking booking) {
        return BookingResponse.fromEntity(booking);
    }

    private void validateTimeRange(Instant start, Instant end) {
        if (start == null || end == null || !start.isAfter(Instant.now())) {
            throw new BadRequestException("Booking start time must be in the future");
        }
        if (!end.isAfter(start)) {
            throw new BadRequestException("Booking end time must be after start time");
        }
    }

    private void releaseSlot(Booking booking) {
        if (booking.getEquipment() == null) {
            return;
        }
        waitlistService.checkAndPromoteWaitlistedCandidate(
                booking.getEquipment().getId(), booking.getStartTime(), booking.getEndTime());
        eventPublisher.publishEvent(new ReleasedTimeEvent(
                this,
                booking.getEquipment().getId(),
                booking.getId(),
                booking.getStartTime().atZone(IST_ZONE).toLocalDateTime(),
                booking.getEndTime().atZone(IST_ZONE).toLocalDateTime(),
                booking.getCancellationReason()
        ));
    }

    private void recordHistory(
            Booking booking, BookingStatus previousStatus, BookingStatus newStatus, User changedBy, String remarks) {
        BookingHistory history = BookingHistory.builder()
                .booking(booking)
                .previousStatus(previousStatus)
                .newStatus(newStatus)
                .changedBy(changedBy)
                .timestamp(Instant.now())
                .remarks(remarks)
                .build();
        bookingHistoryRepository.save(history);
    }

    private User getAuthenticatedUser() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()
                || authentication.getName() == null || authentication.getName().equals("anonymousUser")) {
            throw new ForbiddenException("Authentication is required");
        }
        return getUserByEmail(authentication.getName());
    }

    private User getUserByEmail(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new ForbiddenException("User authentication invalid or not found"));
    }

    private Booking getBookingEntity(Long id) {
        return bookingRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Booking not found with ID: " + id));
    }

    private boolean isOwnerOrManager(User user, Booking booking) {
        return booking.getUser() != null && booking.getUser().getId().equals(user.getId())
                || isAuthorizedManager(user, booking.getEquipment());
    }

    private boolean isAuthorizedManager(User user, Equipment equipment) {
        if (user.getRole() == User.Role.SYSTEM_ADMINISTRATOR) {
            return true;
        }
        boolean managerRole = user.getRole() == User.Role.INSTITUTION_ADMINISTRATOR
                || user.getRole() == User.Role.LAB_MANAGER
                || user.getRole() == User.Role.DEPARTMENT_HEAD
                || user.getRole() == User.Role.LAB_TECHNICIAN;
        if (!managerRole || equipment == null) {
            return false;
        }
        Long userCollegeId = user.getCollegeId() != null ? user.getCollegeId() : user.getInstitutionId();
        Long equipmentCollegeId = equipment.getCollegeId() != null
                ? equipment.getCollegeId()
                : equipment.getInstitutionId();
        return userCollegeId != null && userCollegeId.equals(equipmentCollegeId);
    }
}
