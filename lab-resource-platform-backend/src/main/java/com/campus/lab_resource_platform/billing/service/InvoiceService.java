package com.campus.lab_resource_platform.billing.service;

import com.campus.lab_resource_platform.billing.dto.FinancialSummaryResponse;
import com.campus.lab_resource_platform.billing.dto.InvoiceDetailResponse;
import com.campus.lab_resource_platform.billing.dto.InvoiceGenerationRequest;
import com.campus.lab_resource_platform.billing.dto.InvoiceItemResponse;
import com.campus.lab_resource_platform.billing.dto.InvoiceResponse;
import com.campus.lab_resource_platform.billing.entity.*;
import com.campus.lab_resource_platform.billing.repository.InvoiceItemRepository;
import com.campus.lab_resource_platform.billing.repository.InvoiceNumberCounterRepository;
import com.campus.lab_resource_platform.billing.repository.InvoiceRepository;
import com.campus.lab_resource_platform.billing.repository.UsageChargeRepository;
import com.campus.lab_resource_platform.common.exception.ForbiddenException;
import com.campus.lab_resource_platform.common.exception.ResourceNotFoundException;
import com.campus.lab_resource_platform.user.entity.User;
import com.campus.lab_resource_platform.user.repository.UserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.Year;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

@Service
public class InvoiceService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final InvoiceRepository invoiceRepository;
    private final InvoiceItemRepository invoiceItemRepository;
    private final InvoiceNumberCounterRepository counterRepository;
    private final UsageChargeRepository chargeRepository;
    private final UserRepository userRepository;

    @Value("${app.billing.tax-percentage:0.00}")
    private BigDecimal taxPercentage = BigDecimal.ZERO;

    @Value("${app.billing.invoice-due-days:30}")
    private int invoiceDueDays = 30;

    public InvoiceService(
            InvoiceRepository invoiceRepository,
            InvoiceItemRepository invoiceItemRepository,
            InvoiceNumberCounterRepository counterRepository,
            UsageChargeRepository chargeRepository,
            UserRepository userRepository) {
        this.invoiceRepository = invoiceRepository;
        this.invoiceItemRepository = invoiceItemRepository;
        this.counterRepository = counterRepository;
        this.chargeRepository = chargeRepository;
        this.userRepository = userRepository;
    }

    // ==========================================
    // DRAFT INVOICE GENERATION (INTERNAL & EXTERNAL - M3 T4)
    // ==========================================

    @Transactional
    public List<InvoiceResponse> generateDraftInvoices(
            InvoiceGenerationRequest request,
            String userEmail) {

        User user = getInvoiceUser(userEmail);

        if (user.getRole() != User.Role.INSTITUTION_ADMINISTRATOR) {
            throw new ForbiddenException("Only Institution Administrators can generate invoices");
        }

        Long institutionId = user.getInstitutionId() != null
                ? user.getInstitutionId()
                : user.getCollegeId();

        if (institutionId == null) {
            throw new IllegalArgumentException("User is not associated with an institution");
        }

        if (request == null
                || request.getInvoiceType() == null
                || request.getPeriodStart() == null
                || request.getPeriodEnd() == null) {
            throw new IllegalArgumentException("Invoice type and billing period are required");
        }

        if (request.getPeriodStart().isAfter(request.getPeriodEnd())) {
            throw new IllegalArgumentException("Period start cannot be after period end");
        }

        if (taxPercentage == null || taxPercentage.signum() < 0 || invoiceDueDays < 0) {
            throw new IllegalStateException("Invalid invoice tax or due-date configuration");
        }

        ChargeType chargeType = request.getInvoiceType() == InvoiceType.INTERNAL_CHARGEBACK
                ? ChargeType.INTERNAL
                : ChargeType.EXTERNAL;

        List<UsageCharge> eligibleCharges = chargeRepository.findEligibleChargesForInvoice(
                institutionId,
                chargeType,
                InvoiceChargeStatus.PENDING,
                request.getPeriodStart(),
                request.getPeriodEnd());

        Map<Long, List<UsageCharge>> groupedCharges = new LinkedHashMap<>();

        for (UsageCharge charge : eligibleCharges) {
            Long recipientId;
            if (chargeType == ChargeType.INTERNAL) {
                recipientId = charge.getDepartmentId();
            } else {
                if (charge.getBooking() == null || charge.getBooking().getUser() == null) {
                    continue;
                }
                User recipient = charge.getBooking().getUser();
                recipientId = recipient.getInstitutionId() != null
                        ? recipient.getInstitutionId()
                        : recipient.getCollegeId();
            }

            if (recipientId == null) {
                continue;
            }

            groupedCharges.computeIfAbsent(recipientId, key -> new ArrayList<>()).add(charge);
        }

        List<InvoiceResponse> responses = new ArrayList<>();
        int invoiceYear = Year.now().getValue();

        for (Map.Entry<Long, List<UsageCharge>> entry : groupedCharges.entrySet()) {
            Long recipientId = entry.getKey();
            List<UsageCharge> charges = entry.getValue();

            BigDecimal subtotal = charges.stream()
                    .map(UsageCharge::getTotalCharge)
                    .filter(Objects::nonNull)
                    .reduce(BigDecimal.ZERO, BigDecimal::add)
                    .setScale(2, RoundingMode.HALF_UP);

            BigDecimal taxAmount = subtotal
                    .multiply(taxPercentage)
                    .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);

            BigDecimal total = subtotal.add(taxAmount);

            Long nextNumber = counterRepository.getNextNumber(invoiceYear);
            if (nextNumber == null) {
                throw new IllegalStateException("Unable to generate invoice number");
            }

            String invoiceNumber = String.format("INV-%d-%06d", invoiceYear, nextNumber);
            YearMonth ym = YearMonth.from(request.getPeriodStart().atZone(IST));

            Invoice invoice = Invoice.builder()
                    .invoiceNumber(invoiceNumber)
                    .invoiceType(request.getInvoiceType())
                    .issuerInstitutionId(institutionId)
                    .ownerInstitutionId(institutionId)
                    .billedInstitutionId(chargeType == ChargeType.EXTERNAL ? recipientId : null)
                    .partnerInstitutionId(chargeType == ChargeType.EXTERNAL ? recipientId : null)
                    .billedDepartmentId(chargeType == ChargeType.INTERNAL ? recipientId : null)
                    .billingYear(ym.getYear())
                    .billingMonth(ym.getMonthValue())
                    .periodStart(request.getPeriodStart())
                    .periodEnd(request.getPeriodEnd())
                    .subtotal(subtotal)
                    .taxPercentage(taxPercentage)
                    .taxAmount(taxAmount)
                    .total(total)
                    .totalAmount(total)
                    .invoiceDate(LocalDate.now(IST))
                    .dueDate(LocalDate.now(IST).plusDays(invoiceDueDays))
                    .status(InvoiceStatus.DRAFT)
                    .createdBy(user.getId())
                    .build();

            Invoice savedInvoice = invoiceRepository.save(invoice);

            List<InvoiceItem> items = new ArrayList<>();
            for (UsageCharge charge : charges) {
                InvoiceItem item = InvoiceItem.builder()
                        .invoice(savedInvoice)
                        .usageCharge(charge)
                        .usedMinutes(charge.getUsedMinutes())
                        .hourlyRate(charge.getHourlyRateSnapshot())
                        .amount(charge.getTotalCharge())
                        .build();
                items.add(item);
                charge.setInvoiceStatus(InvoiceChargeStatus.DRAFTED);
            }

            invoiceItemRepository.saveAll(items);
            chargeRepository.saveAll(charges);

            responses.add(toResponse(savedInvoice));
        }

        return responses;
    }

    // ==========================================
    // MONTHLY CONSOLIDATED INVOICES (Used by Cost & Billing UI)
    // ==========================================

    @Transactional
    public List<Invoice> generateMonthlyInvoices(
            Long ownerInstitutionId,
            int year,
            int month) {

        if (ownerInstitutionId == null || ownerInstitutionId <= 0) {
            throw new IllegalArgumentException("Invalid owner institution ID");
        }

        YearMonth billingPeriod = YearMonth.of(year, month);
        Instant startDate = billingPeriod.atDay(1).atStartOfDay(IST).toInstant();
        Instant endDate = billingPeriod.plusMonths(1).atDay(1).atStartOfDay(IST).toInstant();

        List<UsageCharge> externalCharges =
                usageChargeRepositoryFind(ChargeType.EXTERNAL, startDate, endDate);

        List<UsageCharge> ownerCharges = externalCharges.stream()
                .filter(charge -> Objects.equals(charge.getInstitutionId(), ownerInstitutionId))
                .filter(charge -> charge.getUser() != null)
                .filter(charge -> getPartnerInstitutionId(charge) != null)
                .filter(charge -> !Objects.equals(getPartnerInstitutionId(charge), ownerInstitutionId))
                .toList();

        Map<Long, List<UsageCharge>> chargesByPartner =
                ownerCharges.stream().collect(java.util.stream.Collectors.groupingBy(this::getPartnerInstitutionId));

        List<Invoice> generatedInvoices = new ArrayList<>();

        for (Map.Entry<Long, List<UsageCharge>> entry : chargesByPartner.entrySet()) {
            Long partnerInstitutionId = entry.getKey();

            Invoice invoice = invoiceRepository
                    .findByOwnerInstitutionIdAndPartnerInstitutionIdAndBillingYearAndBillingMonth(
                            ownerInstitutionId, partnerInstitutionId, year, month)
                    .orElseGet(() -> createMonthlyDraftInvoice(
                            ownerInstitutionId, partnerInstitutionId, year, month, startDate, endDate));

            if (invoice.getStatus() != InvoiceStatus.DRAFT) {
                continue;
            }

            for (UsageCharge charge : entry.getValue()) {
                if (invoiceItemRepository.existsByUsageChargeId(charge.getId())) {
                    continue;
                }

                BigDecimal amount = charge.getTotalCharge() != null ? charge.getTotalCharge() : BigDecimal.ZERO;
                InvoiceItem item = InvoiceItem.builder()
                        .invoice(invoice)
                        .usageCharge(charge)
                        .description("Equipment usage: "
                                + charge.getEquipment().getName()
                                + " (Booking #"
                                + charge.getBooking().getId()
                                + ")")
                        .usedMinutes(charge.getUsedMinutes())
                        .hourlyRate(charge.getHourlyRateSnapshot())
                        .amount(amount)
                        .build();

                invoice.getItems().add(item);
                charge.setInvoiceStatus(InvoiceChargeStatus.DRAFTED);
            }

            BigDecimal subtotal = invoice.getItems().stream()
                    .map(InvoiceItem::getAmount)
                    .filter(Objects::nonNull)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);

            BigDecimal effectiveTaxPct = taxPercentage != null ? taxPercentage : BigDecimal.ZERO;
            BigDecimal taxAmount = subtotal.multiply(effectiveTaxPct).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
            BigDecimal total = subtotal.add(taxAmount);

            invoice.setSubtotal(subtotal);
            invoice.setTaxPercentage(effectiveTaxPct);
            invoice.setTaxAmount(taxAmount);
            invoice.setTotal(total);
            invoice.setTotalAmount(total);

            generatedInvoices.add(invoiceRepository.save(invoice));
        }

        return generatedInvoices;
    }

    private List<UsageCharge> usageChargeRepositoryFind(ChargeType type, Instant start, Instant end) {
        return chargeRepository.findByChargeTypeAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(type, start, end);
    }

    private Invoice createMonthlyDraftInvoice(
            Long ownerInstitutionId,
            Long partnerInstitutionId,
            int year,
            int month,
            Instant periodStart,
            Instant periodEnd) {

        YearMonth period = YearMonth.of(year, month);
        String invoiceNumber = String.format(
                "INV-%d-%d-%s",
                ownerInstitutionId,
                partnerInstitutionId,
                period.format(DateTimeFormatter.ofPattern("yyyyMM")));

        LocalDate invoiceDate = LocalDate.now(IST);
        LocalDate dueDate = period.plusMonths(1).atDay(15);

        return Invoice.builder()
                .invoiceNumber(invoiceNumber)
                .invoiceType(InvoiceType.EXTERNAL)
                .ownerInstitutionId(ownerInstitutionId)
                .issuerInstitutionId(ownerInstitutionId)
                .partnerInstitutionId(partnerInstitutionId)
                .billedInstitutionId(partnerInstitutionId)
                .billingYear(year)
                .billingMonth(month)
                .periodStart(periodStart)
                .periodEnd(periodEnd)
                .subtotal(BigDecimal.ZERO)
                .taxPercentage(BigDecimal.ZERO)
                .taxAmount(BigDecimal.ZERO)
                .total(BigDecimal.ZERO)
                .totalAmount(BigDecimal.ZERO)
                .status(InvoiceStatus.DRAFT)
                .invoiceDate(invoiceDate)
                .dueDate(dueDate)
                .build();
    }

    private Long getPartnerInstitutionId(UsageCharge charge) {
        if (charge.getUser().getInstitutionId() != null) {
            return charge.getUser().getInstitutionId();
        }
        return charge.getUser().getCollegeId();
    }

    // ==========================================
    // ISSUE / PAY / CANCEL (Role-Verified + Overloads)
    // ==========================================

    @Transactional
    public InvoiceResponse issueInvoice(Long invoiceId, String userEmail) {
        User user = getInvoiceUser(userEmail);
        Long institutionId = getInstitutionId(user);

        Invoice invoice = invoiceRepository.findByIdForUpdate(invoiceId)
                .orElseThrow(() -> new ResourceNotFoundException("Invoice not found"));

        Long issuerInstId = invoice.getIssuerInstitutionId() != null
                ? invoice.getIssuerInstitutionId()
                : invoice.getOwnerInstitutionId();

        if (!Objects.equals(issuerInstId, institutionId)
                || user.getRole() != User.Role.INSTITUTION_ADMINISTRATOR) {
            throw new ForbiddenException("Only the issuing institution administrator can issue this invoice");
        }

        if (invoice.getStatus() != InvoiceStatus.DRAFT) {
            throw new IllegalStateException("Only draft invoices can be issued");
        }

        List<InvoiceItem> items = invoiceItemRepository.findByInvoiceId(invoiceId);
        if (items.isEmpty()) {
            throw new IllegalStateException("An invoice without charge items cannot be issued");
        }

        invoice.setStatus(InvoiceStatus.ISSUED);
        invoice.setIssuedAt(Instant.now());

        for (InvoiceItem item : items) {
            if (item.getUsageCharge() != null) {
                item.getUsageCharge().setInvoiceStatus(InvoiceChargeStatus.INVOICED);
            }
        }

        chargeRepository.saveAll(items.stream().map(InvoiceItem::getUsageCharge).filter(Objects::nonNull).toList());
        return toResponse(invoiceRepository.save(invoice));
    }

    @Transactional
    public Invoice issueInvoice(Long invoiceId) {
        Invoice invoice = getInvoiceById(invoiceId);
        if (invoice.getStatus() != InvoiceStatus.DRAFT) {
            throw new IllegalStateException("Only draft invoices can be issued");
        }
        List<InvoiceItem> items = invoiceItemRepository.findByInvoiceId(invoiceId);
        if ((items == null || items.isEmpty()) && (invoice.getItems() == null || invoice.getItems().isEmpty())) {
            throw new IllegalStateException("Cannot issue an invoice without items");
        }
        invoice.setStatus(InvoiceStatus.ISSUED);
        invoice.setIssuedAt(Instant.now());
        if (items != null) {
            for (InvoiceItem item : items) {
                if (item.getUsageCharge() != null) {
                    item.getUsageCharge().setInvoiceStatus(InvoiceChargeStatus.INVOICED);
                }
            }
        }
        return invoiceRepository.save(invoice);
    }

    @Transactional
    public InvoiceResponse markInvoiceAsPaid(Long invoiceId, String userEmail) {
        User user = getInvoiceUser(userEmail);
        Long institutionId = getInstitutionId(user);

        Invoice invoice = invoiceRepository.findByIdForUpdate(invoiceId)
                .orElseThrow(() -> new ResourceNotFoundException("Invoice not found"));

        Long billedInst = invoice.getBilledInstitutionId() != null
                ? invoice.getBilledInstitutionId()
                : invoice.getPartnerInstitutionId();

        boolean recipientInstitution = billedInst != null && billedInst.equals(institutionId);
        boolean recipientDepartment = invoice.getBilledDepartmentId() != null
                && invoice.getBilledDepartmentId().equals(user.getDepartmentId())
                && user.getRole() == User.Role.DEPARTMENT_HEAD;
        boolean institutionAdmin = user.getRole() == User.Role.INSTITUTION_ADMINISTRATOR;

        if (!((institutionAdmin && recipientInstitution) || recipientDepartment)) {
            throw new ForbiddenException("You are not authorized to mark this invoice as paid");
        }

        if (invoice.getStatus() != InvoiceStatus.ISSUED && invoice.getStatus() != InvoiceStatus.OVERDUE) {
            throw new IllegalStateException("Only issued invoices can be marked as paid");
        }

        invoice.setStatus(InvoiceStatus.PAID);
        invoice.setPaidAt(Instant.now());

        List<InvoiceItem> items = invoiceItemRepository.findByInvoiceId(invoiceId);
        for (InvoiceItem item : items) {
            if (item.getUsageCharge() != null) {
                item.getUsageCharge().setInvoiceStatus(InvoiceChargeStatus.PAID);
            }
        }

        chargeRepository.saveAll(items.stream().map(InvoiceItem::getUsageCharge).filter(Objects::nonNull).toList());
        return toResponse(invoiceRepository.save(invoice));
    }

    @Transactional
    public Invoice markInvoiceAsPaid(Long invoiceId) {
        Invoice invoice = getInvoiceById(invoiceId);
        if (invoice.getStatus() != InvoiceStatus.ISSUED && invoice.getStatus() != InvoiceStatus.OVERDUE) {
            throw new IllegalStateException("Only issued or overdue invoices can be marked as paid");
        }
        invoice.setStatus(InvoiceStatus.PAID);
        invoice.setPaidAt(Instant.now());
        List<InvoiceItem> items = invoiceItemRepository.findByInvoiceId(invoiceId);
        for (InvoiceItem item : items) {
            if (item.getUsageCharge() != null) {
                item.getUsageCharge().setInvoiceStatus(InvoiceChargeStatus.PAID);
            }
        }
        return invoiceRepository.save(invoice);
    }

    @Transactional
    public InvoiceResponse cancelInvoice(Long invoiceId, String userEmail) {
        User user = getInvoiceUser(userEmail);
        Long institutionId = getInstitutionId(user);

        Invoice invoice = invoiceRepository.findByIdForUpdate(invoiceId)
                .orElseThrow(() -> new ResourceNotFoundException("Invoice not found"));

        Long issuerInstId = invoice.getIssuerInstitutionId() != null
                ? invoice.getIssuerInstitutionId()
                : invoice.getOwnerInstitutionId();

        if (!Objects.equals(issuerInstId, institutionId)
                || user.getRole() != User.Role.INSTITUTION_ADMINISTRATOR) {
            throw new ForbiddenException("Only the issuing institution administrator can cancel this invoice");
        }

        if (invoice.getStatus() != InvoiceStatus.DRAFT && invoice.getStatus() != InvoiceStatus.ISSUED) {
            throw new IllegalStateException("Only draft or issued invoices can be cancelled");
        }

        List<InvoiceItem> items = invoiceItemRepository.findByInvoiceId(invoiceId);
        boolean wasDraft = invoice.getStatus() == InvoiceStatus.DRAFT;

        for (InvoiceItem item : items) {
            if (item.getUsageCharge() != null) {
                item.getUsageCharge().setInvoiceStatus(
                        wasDraft ? InvoiceChargeStatus.PENDING : InvoiceChargeStatus.CANCELLED);
            }
        }

        chargeRepository.saveAll(items.stream().map(InvoiceItem::getUsageCharge).filter(Objects::nonNull).toList());
        if (wasDraft) {
            invoiceItemRepository.deleteAll(items);
        }

        invoice.setStatus(InvoiceStatus.CANCELLED);
        invoice.setCancelledAt(Instant.now());
        return toResponse(invoiceRepository.save(invoice));
    }

    @Transactional
    public Invoice cancelInvoice(Long invoiceId) {
        Invoice invoice = getInvoiceById(invoiceId);
        if (invoice.getStatus() != InvoiceStatus.DRAFT) {
            throw new IllegalStateException("Only draft invoices can be cancelled");
        }
        invoice.setStatus(InvoiceStatus.CANCELLED);
        invoice.setCancelledAt(Instant.now());
        return invoiceRepository.save(invoice);
    }

    // ==========================================
    // QUERIES & DETAILS & FINANCIAL SUMMARY
    // ==========================================

    @Transactional(readOnly = true)
    public List<Invoice> getInvoicesIssuedByInstitution(Long institutionId) {
        return invoiceRepository.findByOwnerInstitutionIdOrderByCreatedAtDesc(institutionId);
    }

    @Transactional(readOnly = true)
    public List<Invoice> getInvoicesReceivedByInstitution(Long institutionId) {
        return invoiceRepository.findByPartnerInstitutionIdOrderByCreatedAtDesc(institutionId);
    }

    @Transactional(readOnly = true)
    public Invoice getInvoiceById(Long invoiceId) {
        return invoiceRepository.findById(invoiceId)
                .orElseThrow(() -> new ResourceNotFoundException("Invoice not found with ID: " + invoiceId));
    }

    @Transactional(readOnly = true)
    public Page<InvoiceResponse> getIssuedInvoices(InvoiceStatus status, String userEmail, Pageable pageable) {
        User user = getInvoiceUser(userEmail);
        validateInvoiceReadAccess(user);
        Long institutionId = getInstitutionId(user);
        return invoiceRepository.findIssuedInvoices(institutionId, status, pageable).map(this::toResponse);
    }

    @Transactional(readOnly = true)
    public Page<InvoiceResponse> getReceivedInvoices(InvoiceStatus status, String userEmail, Pageable pageable) {
        User user = getInvoiceUser(userEmail);
        validateInvoiceReadAccess(user);
        Long institutionId = getInstitutionId(user);
        return invoiceRepository.findReceivedInvoices(institutionId, status, pageable).map(this::toResponse);
    }

    @Transactional(readOnly = true)
    public InvoiceDetailResponse getInvoiceDetails(Long invoiceId, String userEmail) {
        User user = getInvoiceUser(userEmail);
        validateInvoiceReadAccess(user);
        Long institutionId = getInstitutionId(user);

        Invoice invoice = invoiceRepository.findById(invoiceId)
                .orElseThrow(() -> new ResourceNotFoundException("Invoice not found"));

        Long issuerInstId = invoice.getIssuerInstitutionId() != null
                ? invoice.getIssuerInstitutionId()
                : invoice.getOwnerInstitutionId();
        Long billedInstId = invoice.getBilledInstitutionId() != null
                ? invoice.getBilledInstitutionId()
                : invoice.getPartnerInstitutionId();

        boolean issuer = Objects.equals(issuerInstId, institutionId);
        boolean recipientInstitution = billedInstId != null && billedInstId.equals(institutionId);
        boolean recipientDepartment = invoice.getBilledDepartmentId() != null
                && invoice.getBilledDepartmentId().equals(user.getDepartmentId());

        if (!issuer && !recipientInstitution && !recipientDepartment) {
            throw new ForbiddenException("You are not authorized to view this invoice");
        }

        List<InvoiceItemResponse> items = invoiceItemRepository.findByInvoiceId(invoiceId)
                .stream()
                .map(this::mapItemToResponse)
                .toList();

        return InvoiceDetailResponse.builder()
                .invoice(toResponse(invoice))
                .items(items)
                .build();
    }

    @Transactional(readOnly = true)
    public FinancialSummaryResponse getFinancialSummary(
            Instant periodStart,
            Instant periodEnd,
            String userEmail) {

        User user = getInvoiceUser(userEmail);
        validateInvoiceReadAccess(user);
        Long institutionId = getInstitutionId(user);

        if (periodStart == null || periodEnd == null || periodStart.isAfter(periodEnd)) {
            throw new IllegalArgumentException("A valid financial summary period is required");
        }

        List<InvoiceStatus> activeStatuses = List.of(InvoiceStatus.ISSUED, InvoiceStatus.PAID, InvoiceStatus.OVERDUE);

        List<Invoice> issuedInvoices = invoiceRepository.findIssuedInvoicesForFinancialSummary(
                institutionId, periodStart, periodEnd, activeStatuses);
        List<Invoice> receivedInvoices = invoiceRepository.findReceivedInvoicesForFinancialSummary(
                institutionId, periodStart, periodEnd, activeStatuses);

        BigDecimal totalIssued = BigDecimal.ZERO;
        BigDecimal paidIssued = BigDecimal.ZERO;
        BigDecimal outstandingIssued = BigDecimal.ZERO;
        BigDecimal overdueIssued = BigDecimal.ZERO;

        for (Invoice invoice : issuedInvoices) {
            BigDecimal total = invoice.getTotal() != null ? invoice.getTotal()
                    : (invoice.getTotalAmount() != null ? invoice.getTotalAmount() : BigDecimal.ZERO);
            totalIssued = totalIssued.add(total);

            if (invoice.getStatus() == InvoiceStatus.PAID) {
                paidIssued = paidIssued.add(total);
            } else {
                outstandingIssued = outstandingIssued.add(total);
                if (invoice.getStatus() == InvoiceStatus.OVERDUE
                        || (invoice.getDueDate() != null && invoice.getDueDate().isBefore(LocalDate.now()))) {
                    overdueIssued = overdueIssued.add(total);
                }
            }
        }

        BigDecimal totalReceived = BigDecimal.ZERO;
        BigDecimal paidReceived = BigDecimal.ZERO;
        BigDecimal outstandingReceived = BigDecimal.ZERO;
        BigDecimal overdueReceived = BigDecimal.ZERO;

        for (Invoice invoice : receivedInvoices) {
            BigDecimal total = invoice.getTotal() != null ? invoice.getTotal()
                    : (invoice.getTotalAmount() != null ? invoice.getTotalAmount() : BigDecimal.ZERO);
            totalReceived = totalReceived.add(total);

            if (invoice.getStatus() == InvoiceStatus.PAID) {
                paidReceived = paidReceived.add(total);
            } else {
                outstandingReceived = outstandingReceived.add(total);
                if (invoice.getStatus() == InvoiceStatus.OVERDUE
                        || (invoice.getDueDate() != null && invoice.getDueDate().isBefore(LocalDate.now()))) {
                    overdueReceived = overdueReceived.add(total);
                }
            }
        }

        BigDecimal pendingCharges = chargeRepository.sumPendingUninvoicedCharges(
                institutionId,
                InvoiceChargeStatus.PENDING,
                List.of(ChargeType.INTERNAL, ChargeType.EXTERNAL),
                periodStart,
                periodEnd);

        if (pendingCharges == null) {
            pendingCharges = BigDecimal.ZERO;
        }

        return FinancialSummaryResponse.builder()
                .institutionId(institutionId)
                .periodStart(periodStart)
                .periodEnd(periodEnd)
                .totalIssuedAmount(totalIssued)
                .paidIssuedAmount(paidIssued)
                .outstandingIssuedAmount(outstandingIssued)
                .overdueIssuedAmount(overdueIssued)
                .totalReceivedAmount(totalReceived)
                .paidReceivedAmount(paidReceived)
                .outstandingReceivedAmount(outstandingReceived)
                .overdueReceivedAmount(overdueReceived)
                .pendingUninvoicedCharges(pendingCharges)
                .build();
    }

    @Scheduled(cron = "0 0 1 * * *", zone = "Asia/Kolkata")
    @Transactional
    public void updateOverdueInvoices() {
        LocalDate today = LocalDate.now(IST);
        List<Invoice> issuedInvoices = invoiceRepository.findByStatus(InvoiceStatus.ISSUED);
        for (Invoice invoice : issuedInvoices) {
            if (invoice.getDueDate() != null && invoice.getDueDate().isBefore(today)) {
                invoice.setStatus(InvoiceStatus.OVERDUE);
                invoiceRepository.save(invoice);
            }
        }
    }

    public InvoiceResponse mapToResponse(Invoice invoice) {
        return toResponse(invoice);
    }

    private InvoiceResponse toResponse(Invoice invoice) {
        List<InvoiceItemResponse> items = invoice.getItems() == null
                ? List.of()
                : invoice.getItems().stream().map(this::mapItemToResponse).toList();

        BigDecimal resolvedTotal = invoice.getTotal() != null
                ? invoice.getTotal()
                : (invoice.getTotalAmount() != null ? invoice.getTotalAmount() : BigDecimal.ZERO);

        Long issuer = invoice.getIssuerInstitutionId() != null
                ? invoice.getIssuerInstitutionId()
                : invoice.getOwnerInstitutionId();
        Long billedInst = invoice.getBilledInstitutionId() != null
                ? invoice.getBilledInstitutionId()
                : invoice.getPartnerInstitutionId();

        return InvoiceResponse.builder()
                .id(invoice.getId())
                .invoiceNumber(invoice.getInvoiceNumber())
                .invoiceType(invoice.getInvoiceType())
                .issuerInstitutionId(issuer)
                .ownerInstitutionId(issuer)
                .billedInstitutionId(billedInst)
                .partnerInstitutionId(billedInst)
                .billedDepartmentId(invoice.getBilledDepartmentId())
                .billingYear(invoice.getBillingYear())
                .billingMonth(invoice.getBillingMonth())
                .periodStart(invoice.getPeriodStart())
                .periodEnd(invoice.getPeriodEnd())
                .subtotal(invoice.getSubtotal())
                .taxPercentage(invoice.getTaxPercentage())
                .taxAmount(invoice.getTaxAmount())
                .total(resolvedTotal)
                .totalAmount(resolvedTotal)
                .dueDate(invoice.getDueDate())
                .invoiceDate(invoice.getInvoiceDate())
                .status(invoice.getStatus())
                .issuedAt(invoice.getIssuedAt())
                .paidAt(invoice.getPaidAt())
                .cancelledAt(invoice.getCancelledAt())
                .createdAt(invoice.getCreatedAt())
                .overdue((invoice.getStatus() == InvoiceStatus.ISSUED || invoice.getStatus() == InvoiceStatus.OVERDUE)
                        && invoice.getDueDate() != null
                        && invoice.getDueDate().isBefore(LocalDate.now()))
                .items(items)
                .build();
    }

    private InvoiceItemResponse mapItemToResponse(InvoiceItem item) {
        UsageCharge charge = item.getUsageCharge();
        return InvoiceItemResponse.builder()
                .id(item.getId())
                .usageChargeId(charge != null ? charge.getId() : null)
                .bookingId(charge != null && charge.getBooking() != null ? charge.getBooking().getId() : null)
                .equipmentId(charge != null && charge.getEquipment() != null ? charge.getEquipment().getId() : null)
                .description(item.getDescription())
                .usedMinutes(item.getUsedMinutes())
                .hourlyRate(item.getHourlyRate())
                .amount(item.getAmount())
                .createdAt(item.getCreatedAt())
                .build();
    }

    private User getInvoiceUser(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
    }

    private Long getInstitutionId(User user) {
        Long institutionId = user.getInstitutionId() != null ? user.getInstitutionId() : user.getCollegeId();
        if (institutionId == null) {
            throw new ForbiddenException("User is not associated with an institution");
        }
        return institutionId;
    }

    private void validateInvoiceReadAccess(User user) {
        if (user.getRole() != User.Role.INSTITUTION_ADMINISTRATOR
                && user.getRole() != User.Role.DEPARTMENT_HEAD
                && user.getRole() != User.Role.LAB_MANAGER) {
            throw new ForbiddenException("You are not authorized to view invoices");
        }
    }
}
