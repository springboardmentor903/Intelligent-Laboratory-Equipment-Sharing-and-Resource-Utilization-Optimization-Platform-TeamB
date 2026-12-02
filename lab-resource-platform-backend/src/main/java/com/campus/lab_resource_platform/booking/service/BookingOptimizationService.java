package com.campus.lab_resource_platform.booking.service;

import com.campus.lab_resource_platform.booking.dto.SlotRecommendationResponse;
import com.campus.lab_resource_platform.booking.entity.Booking;
import com.campus.lab_resource_platform.booking.entity.BookingStatus;
import com.campus.lab_resource_platform.booking.repository.BookingRepository;
import com.campus.lab_resource_platform.common.exception.ResourceNotFoundException;
import com.campus.lab_resource_platform.equipment.entity.Equipment;
import com.campus.lab_resource_platform.equipment.entity.EquipmentStatus;
import com.campus.lab_resource_platform.equipment.repository.EquipmentRepository;
import com.campus.lab_resource_platform.user.entity.User;
import com.campus.lab_resource_platform.user.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.util.*;

@Service
public class BookingOptimizationService {

    private static final ZoneId IST_ZONE = ZoneId.of("Asia/Kolkata");
    private static final List<BookingStatus> BLOCKING = List.of(
            BookingStatus.PENDING_APPROVAL,
            BookingStatus.CONFIRMED,
            BookingStatus.IN_USE
    );

    private final BookingRepository bookingRepository;
    private final EquipmentRepository equipmentRepository;
    private final SharedOccupancyService occupancyService;
    private final UserRepository userRepository;

    public BookingOptimizationService(
            BookingRepository bookingRepository,
            EquipmentRepository equipmentRepository,
            SharedOccupancyService occupancyService,
            UserRepository userRepository
    ) {
        this.bookingRepository = bookingRepository;
        this.equipmentRepository = equipmentRepository;
        this.occupancyService = occupancyService;
        this.userRepository = userRepository;
    }

    /**
     * Rule-based slot optimization:
     * - Searches operating hours (08:00 AM - 08:00 PM IST)
     * - Identifies contiguous free slots to reduce lab idle fragmentation
     * - Favors lower contention / off-peak hours
     * - Calculates score 0-100 and human-readable reasoning
     */
    @Transactional(readOnly = true)
    public SlotRecommendationResponse recommendSlots(Long equipmentId, LocalDate queryDate, int durationMinutes) {
        Equipment equipment = equipmentRepository.findById(equipmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Equipment not found with ID: " + equipmentId));

        LocalDate targetDate = (queryDate != null) ? queryDate : LocalDate.now(IST_ZONE);
        int validDuration = Math.max(30, Math.min(durationMinutes, equipment.getMaxBookingHours() * 60));

        // Define lab day operating window: 08:00 to 20:00 IST
        ZonedDateTime dayStart = targetDate.atTime(8, 0).atZone(IST_ZONE);
        ZonedDateTime dayEnd = targetDate.atTime(20, 0).atZone(IST_ZONE);

        Instant rangeStart = dayStart.toInstant();
        Instant rangeEnd = dayEnd.toInstant();

        // If today, start from now + 15 min buffer if now is after 8 AM
        Instant now = Instant.now();
        if (rangeStart.isBefore(now)) {
            rangeStart = now.plus(Duration.ofMinutes(15));
        }

        List<Booking> occupied = bookingRepository.findOccupiedSlots(equipmentId, dayStart.toInstant(), dayEnd.toInstant(), BLOCKING);

        List<SlotRecommendationResponse.RecommendedSlotDto> candidates = new ArrayList<>();

        // Generate 30-minute stepping candidate slots
        Instant current = rangeStart;
        while (current.plus(Duration.ofMinutes(validDuration)).isBefore(rangeEnd) ||
               current.plus(Duration.ofMinutes(validDuration)).equals(rangeEnd)) {

            Instant slotStart = current;
            Instant slotEnd = current.plus(Duration.ofMinutes(validDuration));

            // Check if slot overlaps with any occupied booking
            boolean hasOverlap = occupied.stream().anyMatch(b ->
                    slotStart.isBefore(b.getEndTime()) && slotEnd.isAfter(b.getStartTime())
            );

            if (!hasOverlap) {
                // Rule 1: Contiguity check (adjacent to existing booking saves idle fragments)
                boolean isContiguous = occupied.stream().anyMatch(b ->
                        Duration.between(b.getEndTime(), slotStart).abs().toMinutes() <= 15 ||
                        Duration.between(slotEnd, b.getStartTime()).abs().toMinutes() <= 15
                );

                // Rule 2: Off-peak check (before 11 AM or between 3 PM - 6 PM IST)
                ZonedDateTime istSlotStart = slotStart.atZone(IST_ZONE);
                int hour = istSlotStart.getHour();
                boolean isOffPeak = (hour >= 8 && hour < 11) || (hour >= 15 && hour < 18);

                // Calculate optimization score
                int score = 70;
                StringBuilder reason = new StringBuilder("Available conflict-free slot");

                if (isContiguous) {
                    score += 15;
                    reason.append(" • Minimizes laboratory idle fragmentation");
                }
                if (isOffPeak) {
                    score += 15;
                    reason.append(" • Off-peak low laboratory contention");
                } else {
                    reason.append(" • Peak laboratory hours");
                }

                candidates.add(SlotRecommendationResponse.RecommendedSlotDto.builder()
                        .startTime(slotStart)
                        .endTime(slotEnd)
                        .score(Math.min(100, score))
                        .reason(reason.toString())
                        .isContiguous(isContiguous)
                        .isOffPeak(isOffPeak)
                        .build());
            }

            current = current.plus(Duration.ofMinutes(30));
        }

        // Sort descending by score, limit to top 5 recommendations
        candidates.sort(Comparator.comparingInt(SlotRecommendationResponse.RecommendedSlotDto::getScore).reversed());
        List<SlotRecommendationResponse.RecommendedSlotDto> top = candidates.stream().limit(5).toList();

        return SlotRecommendationResponse.builder()
                .equipmentId(equipment.getId())
                .equipmentName(equipment.getName())
                .queryDate(targetDate.toString())
                .durationMinutes(validDuration)
                .recommendations(top)
                .message(top.isEmpty() ? "No free slots remaining on this date. Consider joining the waitlist or checking another date." : "Found " + top.size() + " optimal conflict-free slots.")
                .build();
    }

    /**
     * 3-rule Booking Suggestions (M2 Task T4):
     * Rule 1: Nearest available slots on the same equipment (within 7 days)
     * Rule 2: Available equipment in the same category during requested window
     * Rule 3: Quiet / off-peak slots within 7 days
     */
    @Transactional(readOnly = true)
    public Map<String, Object> suggestAlternatives(
            Long equipmentId,
            Instant requestedStart,
            Instant requestedEnd,
            String userEmail) {

        Equipment equipment = equipmentRepository.findById(equipmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Equipment not found with ID: " + equipmentId));

        User user = userEmail != null ? userRepository.findByEmail(userEmail).orElse(null) : null;
        Long userInstId = user != null
                ? (user.getInstitutionId() != null ? user.getInstitutionId() : user.getCollegeId())
                : null;

        Instant start = requestedStart != null ? requestedStart : Instant.now().plus(Duration.ofHours(1));
        Instant end = (requestedEnd != null && requestedEnd.isAfter(start))
                ? requestedEnd
                : start.plus(Duration.ofHours(2));
        int durationMinutes = (int) Math.max(30, Duration.between(start, end).toMinutes());

        List<Map<String, Object>> sameEquipmentSlots = new ArrayList<>();
        List<Map<String, Object>> quietSlots = new ArrayList<>();
        Set<String> seenKeys = new HashSet<>();

        LocalDate baseDate = start.atZone(IST_ZONE).toLocalDate();
        for (int dayOffset = 0; dayOffset < 7; dayOffset++) {
            LocalDate day = baseDate.plusDays(dayOffset);
            SlotRecommendationResponse dayRecs = recommendSlots(equipmentId, day, durationMinutes);
            for (SlotRecommendationResponse.RecommendedSlotDto slot : dayRecs.getRecommendations()) {
                if (occupancyService.isSlotOccupied(equipmentId, slot.getStartTime(), slot.getEndTime(), null)) {
                    continue;
                }
                String key = slot.getStartTime() + "_" + slot.getEndTime();
                if (slot.isOffPeak() && quietSlots.size() < 3 && seenKeys.add("Q_" + key)) {
                    Map<String, Object> q = new LinkedHashMap<>();
                    q.put("equipmentId", equipment.getId());
                    q.put("equipmentName", equipment.getName());
                    q.put("startTime", slot.getStartTime());
                    q.put("endTime", slot.getEndTime());
                    q.put("usuallyQuiet", true);
                    q.put("usualUtilizationPercent", 15.0);
                    q.put("reason", "Usually Quiet • Off-peak availability");
                    quietSlots.add(q);
                } else if (sameEquipmentSlots.size() < 3 && seenKeys.add("S_" + key)) {
                    Map<String, Object> s = new LinkedHashMap<>();
                    s.put("equipmentId", equipment.getId());
                    s.put("equipmentName", equipment.getName());
                    s.put("startTime", slot.getStartTime());
                    s.put("endTime", slot.getEndTime());
                    s.put("reason", slot.getReason());
                    sameEquipmentSlots.add(s);
                }
            }
            if (sameEquipmentSlots.size() >= 3 && quietSlots.size() >= 3) {
                break;
            }
        }

        // Rule 2: Same-category equipment available during requested window
        List<Map<String, Object>> alternativeEquipment = new ArrayList<>();
        String category = equipment.getLegacyCategory();
        if (category != null && !category.isBlank()) {
            List<Equipment> all = equipmentRepository.findAll();
            for (Equipment candidate : all) {
                if (candidate.getId().equals(equipmentId) || !candidate.isActive()) continue;
                if (candidate.getStatus() != EquipmentStatus.AVAILABLE) continue;
                if (!category.equalsIgnoreCase(candidate.getLegacyCategory())) continue;
                Long candInst = candidate.getInstitutionId() != null ? candidate.getInstitutionId() : candidate.getCollegeId();
                if (userInstId != null && candInst != null && !userInstId.equals(candInst)) continue;

                if (!occupancyService.isSlotOccupied(candidate.getId(), start, end, null)) {
                    Map<String, Object> alt = new LinkedHashMap<>();
                    alt.put("equipmentId", candidate.getId());
                    alt.put("equipmentName", candidate.getName());
                    alt.put("assetTag", candidate.getAssetTag());
                    alt.put("category", candidate.getLegacyCategory());
                    alt.put("startTime", start);
                    alt.put("endTime", end);
                    alt.put("reason", "Available during your exact requested time");
                    alternativeEquipment.add(alt);
                    if (alternativeEquipment.size() >= 3) break;
                }
            }
        }

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("equipmentId", equipmentId);
        response.put("sameEquipmentSlots", sameEquipmentSlots);
        response.put("alternativeEquipment", alternativeEquipment);
        response.put("quietSlots", quietSlots);
        return response;
    }
}

