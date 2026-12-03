package com.campus.lab_resource_platform.billing.service;

import com.campus.lab_resource_platform.billing.entity.ChargeType;
import com.campus.lab_resource_platform.billing.entity.Invoice;
import com.campus.lab_resource_platform.billing.entity.InvoiceItem;
import com.campus.lab_resource_platform.billing.entity.InvoiceStatus;
import com.campus.lab_resource_platform.billing.entity.UsageCharge;
import com.campus.lab_resource_platform.billing.repository.InvoiceItemRepository;
import com.campus.lab_resource_platform.billing.repository.InvoiceRepository;
import com.campus.lab_resource_platform.billing.repository.UsageChargeRepository;
import com.campus.lab_resource_platform.booking.entity.Booking;
import com.campus.lab_resource_platform.equipment.entity.Equipment;
import com.campus.lab_resource_platform.user.entity.User;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class InvoiceServiceTest {

    @Mock
    private InvoiceRepository invoiceRepository;

    @Mock
    private InvoiceItemRepository invoiceItemRepository;

    @Mock
    private UsageChargeRepository usageChargeRepository;

    @InjectMocks
    private InvoiceService invoiceService;

    @Test
    void generateMonthlyInvoices_CreatesDraftInvoiceForPartnerInstitution() {
        User externalUser = new User();
        externalUser.setId(2L);
        externalUser.setInstitutionId(20L);

        Equipment equipment = Equipment.builder()
                .id(5L)
                .name("Spectrometer")
                .build();

        Booking booking = Booking.builder()
                .id(50L)
                .equipment(equipment)
                .user(externalUser)
                .build();

        UsageCharge charge = UsageCharge.builder()
                .id(100L)
                .institutionId(10L)
                .user(externalUser)
                .equipment(equipment)
                .booking(booking)
                .chargeType(ChargeType.EXTERNAL)
                .usedMinutes(120)
                .hourlyRateSnapshot(new BigDecimal("500.00"))
                .totalCharge(new BigDecimal("1000.00"))
                .createdAt(Instant.parse("2026-10-15T10:00:00Z"))
                .build();

        when(usageChargeRepository.findByChargeTypeAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(
                eq(ChargeType.EXTERNAL), any(Instant.class), any(Instant.class)))
                .thenReturn(List.of(charge));

        when(invoiceRepository.findByOwnerInstitutionIdAndPartnerInstitutionIdAndBillingYearAndBillingMonth(
                10L, 20L, 2026, 10))
                .thenReturn(Optional.empty());

        when(invoiceItemRepository.existsByUsageChargeId(100L)).thenReturn(false);

        when(invoiceRepository.save(any(Invoice.class))).thenAnswer(invocation -> {
            Invoice inv = invocation.getArgument(0);
            inv.setId(1L);
            return inv;
        });

        List<Invoice> result = invoiceService.generateMonthlyInvoices(10L, 2026, 10);

        assertEquals(1, result.size());
        Invoice invoice = result.get(0);
        assertEquals("INV-10-20-202610", invoice.getInvoiceNumber());
        assertEquals(InvoiceStatus.DRAFT, invoice.getStatus());
        assertEquals(new BigDecimal("1000.00"), invoice.getSubtotal());
        assertEquals(new BigDecimal("1000.00"), invoice.getTotalAmount());
        assertEquals(1, invoice.getItems().size());
    }

    @Test
    void generateMonthlyInvoices_RejectsInvalidOwnerInstitutionId() {
        assertThrows(IllegalArgumentException.class,
                () -> invoiceService.generateMonthlyInvoices(0L, 2026, 10));
        assertThrows(IllegalArgumentException.class,
                () -> invoiceService.generateMonthlyInvoices(null, 2026, 10));
    }

    @Test
    void issueInvoice_TransitionsDraftWithItemsToIssued() {
        InvoiceItem item = InvoiceItem.builder()
                .id(1L)
                .description("Spectrometer usage")
                .usedMinutes(60)
                .hourlyRate(new BigDecimal("500.00"))
                .amount(new BigDecimal("500.00"))
                .build();

        Invoice draft = Invoice.builder()
                .id(1L)
                .invoiceNumber("INV-10-20-202610")
                .ownerInstitutionId(10L)
                .partnerInstitutionId(20L)
                .billingYear(2026)
                .billingMonth(10)
                .status(InvoiceStatus.DRAFT)
                .items(new ArrayList<>(List.of(item)))
                .build();

        when(invoiceRepository.findById(1L)).thenReturn(Optional.of(draft));
        when(invoiceRepository.save(any(Invoice.class))).thenAnswer(inv -> inv.getArgument(0));

        Invoice issued = invoiceService.issueInvoice(1L);

        assertEquals(InvoiceStatus.ISSUED, issued.getStatus());
    }

    @Test
    void issueInvoice_RejectsDraftWithoutItems() {
        Invoice emptyDraft = Invoice.builder()
                .id(2L)
                .status(InvoiceStatus.DRAFT)
                .items(new ArrayList<>())
                .build();

        when(invoiceRepository.findById(2L)).thenReturn(Optional.of(emptyDraft));

        assertThrows(IllegalStateException.class, () -> invoiceService.issueInvoice(2L));
    }

    @Test
    void markInvoiceAsPaid_TransitionsIssuedToPaid() {
        Invoice issued = Invoice.builder()
                .id(3L)
                .status(InvoiceStatus.ISSUED)
                .build();

        when(invoiceRepository.findById(3L)).thenReturn(Optional.of(issued));
        when(invoiceRepository.save(any(Invoice.class))).thenAnswer(inv -> inv.getArgument(0));

        Invoice paid = invoiceService.markInvoiceAsPaid(3L);

        assertEquals(InvoiceStatus.PAID, paid.getStatus());
        assertNotNull(paid.getPaidAt());
    }

    @Test
    void markInvoiceAsPaid_RejectsDraftInvoice() {
        Invoice draft = Invoice.builder()
                .id(4L)
                .status(InvoiceStatus.DRAFT)
                .build();

        when(invoiceRepository.findById(4L)).thenReturn(Optional.of(draft));

        assertThrows(IllegalStateException.class, () -> invoiceService.markInvoiceAsPaid(4L));
    }

    @Test
    void cancelInvoice_TransitionsDraftToCancelled() {
        Invoice draft = Invoice.builder()
                .id(5L)
                .status(InvoiceStatus.DRAFT)
                .build();

        when(invoiceRepository.findById(5L)).thenReturn(Optional.of(draft));
        when(invoiceRepository.save(any(Invoice.class))).thenAnswer(inv -> inv.getArgument(0));

        Invoice cancelled = invoiceService.cancelInvoice(5L);

        assertEquals(InvoiceStatus.CANCELLED, cancelled.getStatus());
    }

    @Test
    void updateOverdueInvoices_MarksPastDueIssuedInvoicesOverdue() {
        LocalDate yesterday = LocalDate.now(ZoneId.of("Asia/Kolkata")).minusDays(1);
        Invoice overdueCandidate = Invoice.builder()
                .id(6L)
                .status(InvoiceStatus.ISSUED)
                .dueDate(yesterday)
                .build();

        when(invoiceRepository.findByStatus(InvoiceStatus.ISSUED)).thenReturn(List.of(overdueCandidate));
        when(invoiceRepository.save(any(Invoice.class))).thenAnswer(inv -> inv.getArgument(0));

        invoiceService.updateOverdueInvoices();

        assertEquals(InvoiceStatus.OVERDUE, overdueCandidate.getStatus());
        verify(invoiceRepository).save(overdueCandidate);
    }
}
