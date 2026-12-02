
package com.campus.lab_resource_platform.billing.controller;

import com.campus.lab_resource_platform.billing.dto.InvoiceDetailResponse;
import com.campus.lab_resource_platform.billing.dto.InvoiceItemResponse;
import com.campus.lab_resource_platform.billing.dto.InvoiceResponse;
import com.campus.lab_resource_platform.billing.entity.InvoiceStatus;
import com.campus.lab_resource_platform.billing.service.InvoiceService;
import com.campus.lab_resource_platform.billing.dto.FinancialSummaryResponse;
import com.campus.lab_resource_platform.billing.service.InvoicePdfExportService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;

import com.campus.lab_resource_platform.billing.entity.Invoice;
import com.campus.lab_resource_platform.billing.entity.InvoiceItem;
import com.campus.lab_resource_platform.user.entity.User;
import com.campus.lab_resource_platform.user.repository.UserRepository;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/billing/invoices")
public class InvoiceController {

    private final InvoiceService invoiceService;
    private final InvoicePdfExportService invoicePdfExportService;
    private final UserRepository userRepository;

    public InvoiceController(
        InvoiceService invoiceService,
        InvoicePdfExportService invoicePdfExportService,
        UserRepository userRepository) {

        this.invoiceService = invoiceService;
        this.invoicePdfExportService = invoicePdfExportService;
        this.userRepository = userRepository;
    }

    // Generate monthly invoices
    @PostMapping("/generate")
    public ResponseEntity<List<InvoiceResponse>> generateMonthlyInvoices(
            @RequestParam Long ownerInstitutionId,
            @RequestParam int year,
            @RequestParam int month) {

        List<Invoice> invoices =
                invoiceService.generateMonthlyInvoices(
                        ownerInstitutionId,
                        year,
                        month
                );

        List<InvoiceResponse> response = invoices.stream()
                .map(this::mapToResponse)
                .toList();

        return ResponseEntity.ok(response);
    }

    // Get invoices issued by an institution
    @GetMapping("/issued")
    public ResponseEntity<List<InvoiceResponse>> getIssuedInvoices(
            @RequestParam(required = false) Long institutionId,
            Authentication authentication) {

        Long resolvedInstitutionId = resolveInstitutionId(institutionId, authentication);

        List<InvoiceResponse> response =
                invoiceService
                        .getInvoicesIssuedByInstitution(resolvedInstitutionId)
                        .stream()
                        .map(this::mapToResponse)
                        .toList();

        return ResponseEntity.ok(response);
    }

    // Get invoices received by an institution
    @GetMapping("/received")
    public ResponseEntity<List<InvoiceResponse>> getReceivedInvoices(
            @RequestParam(required = false) Long institutionId,
            Authentication authentication) {

        Long resolvedInstitutionId = resolveInstitutionId(institutionId, authentication);

        List<InvoiceResponse> response =
                invoiceService
                        .getInvoicesReceivedByInstitution(resolvedInstitutionId)
                        .stream()
                        .map(this::mapToResponse)
                        .toList();

        return ResponseEntity.ok(response);
    }

    private Long resolveInstitutionId(Long institutionId, Authentication authentication) {
        if (institutionId != null) {
            return institutionId;
        }
        if (authentication != null && authentication.getName() != null) {
            User user = userRepository.findByEmail(authentication.getName()).orElse(null);
            if (user != null) {
                return user.getInstitutionId() != null ? user.getInstitutionId() : user.getCollegeId();
            }
        }
        throw new IllegalArgumentException("institutionId is required");
    }

    // Get invoice by ID
    @GetMapping("/{invoiceId}")
    public ResponseEntity<InvoiceResponse> getInvoiceById(
            @PathVariable Long invoiceId) {

        Invoice invoice = invoiceService.getInvoiceById(invoiceId);

        return ResponseEntity.ok(mapToResponse(invoice));
    }

    // Issue an invoice
    @PutMapping("/{invoiceId}/issue")
    public ResponseEntity<InvoiceResponse> issueInvoice(
            @PathVariable Long invoiceId) {

        Invoice invoice = invoiceService.issueInvoice(invoiceId);

        return ResponseEntity.ok(mapToResponse(invoice));
    }

    // Mark invoice as paid
    @PutMapping("/{invoiceId}/pay")
    public ResponseEntity<InvoiceResponse> markInvoiceAsPaid(
            @PathVariable Long invoiceId) {

        Invoice invoice =
                invoiceService.markInvoiceAsPaid(invoiceId);

        return ResponseEntity.ok(mapToResponse(invoice));
    }

    // Cancel a draft invoice
    @PutMapping("/{invoiceId}/cancel")
    public ResponseEntity<InvoiceResponse> cancelInvoice(
            @PathVariable Long invoiceId) {

        Invoice invoice = invoiceService.cancelInvoice(invoiceId);

        return ResponseEntity.ok(mapToResponse(invoice));
    }

    // Convert Invoice entity to response DTO
    private InvoiceResponse mapToResponse(Invoice invoice) {

        List<InvoiceItemResponse> items =
                invoice.getItems() == null
                        ? List.of()
                        : invoice.getItems().stream()
                        .map(this::mapItemToResponse)
                        .toList();

        return InvoiceResponse.builder()
                .id(invoice.getId())
                .invoiceNumber(invoice.getInvoiceNumber())
                .ownerInstitutionId(invoice.getOwnerInstitutionId())
                .partnerInstitutionId(invoice.getPartnerInstitutionId())
                .billingYear(invoice.getBillingYear())
                .billingMonth(invoice.getBillingMonth())
                .subtotal(invoice.getSubtotal())
                .totalAmount(invoice.getTotalAmount())
                .status(invoice.getStatus())
                .invoiceDate(invoice.getInvoiceDate())
                .dueDate(invoice.getDueDate())
                .paidAt(invoice.getPaidAt())
                .items(items)
                .build();
    }

    // Convert InvoiceItem entity to response DTO
    private InvoiceItemResponse mapItemToResponse(
            InvoiceItem item) {

        return InvoiceItemResponse.builder()
                .id(item.getId())
                .usageChargeId(
                        item.getUsageCharge() != null
                                ? item.getUsageCharge().getId()
                                : null
                )
                .description(item.getDescription())
                .usedMinutes(item.getUsedMinutes())
                .hourlyRate(item.getHourlyRate())
                .amount(item.getAmount())
                .build();
    }

    @GetMapping(value = "/{invoiceId}/pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    public ResponseEntity<byte[]> downloadInvoicePdf(
            @PathVariable Long invoiceId,
            Authentication authentication) {

        Invoice invoice = invoiceService.getInvoiceById(invoiceId);
        InvoiceResponse response = mapToResponse(invoice);
        InvoiceDetailResponse details = InvoiceDetailResponse.builder()
                .invoice(response)
                .items(response.getItems())
                .build();

        byte[] pdf = invoicePdfExportService.exportToPdf(details);

        return ResponseEntity.ok()
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\""
                                + response.getInvoiceNumber()
                                + ".pdf\"")
                .contentType(MediaType.APPLICATION_PDF)
                .body(pdf);
    }

}
