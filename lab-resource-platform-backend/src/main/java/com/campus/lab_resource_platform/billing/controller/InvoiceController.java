package com.campus.lab_resource_platform.billing.controller;

import com.campus.lab_resource_platform.billing.dto.FinancialSummaryResponse;
import com.campus.lab_resource_platform.billing.dto.InvoiceDetailResponse;
import com.campus.lab_resource_platform.billing.dto.InvoiceGenerationRequest;
import com.campus.lab_resource_platform.billing.dto.InvoiceResponse;
import com.campus.lab_resource_platform.billing.entity.Invoice;
import com.campus.lab_resource_platform.billing.entity.InvoiceStatus;
import com.campus.lab_resource_platform.billing.service.InvoicePdfExportService;
import com.campus.lab_resource_platform.billing.service.InvoiceService;
import com.campus.lab_resource_platform.user.entity.User;
import com.campus.lab_resource_platform.user.repository.UserRepository;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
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
    @PostMapping("/generate")
    public ResponseEntity<List<InvoiceResponse>> generateMonthlyInvoices(
            @RequestParam Long ownerInstitutionId,
            @RequestParam int year,
            @RequestParam int month) {
        List<Invoice> invoices = invoiceService.generateMonthlyInvoices(ownerInstitutionId, year, month);
        return ResponseEntity.ok(invoices.stream().map(invoiceService::mapToResponse).toList());
    }

    @PostMapping("/drafts")
    public ResponseEntity<List<InvoiceResponse>> generateDraftInvoices(
            @Valid @RequestBody InvoiceGenerationRequest request,
            Authentication authentication) {
        return ResponseEntity.ok(invoiceService.generateDraftInvoices(request, authentication.getName()));
    }

    @GetMapping("/issued")
    public ResponseEntity<?> getIssuedInvoices(
            @RequestParam(required = false) Long institutionId,
            @RequestParam(required = false) InvoiceStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            Authentication authentication) {
        if (status != null) {
            Pageable pageable = PageRequest.of(page, size);
            Page<InvoiceResponse> result = invoiceService.getIssuedInvoices(status, authentication.getName(), pageable);
            return ResponseEntity.ok(result);
        }
        Long resolvedInstitutionId = resolveInstitutionId(institutionId, authentication);
        List<InvoiceResponse> list = invoiceService.getInvoicesIssuedByInstitution(resolvedInstitutionId)
                .stream()
                .map(invoiceService::mapToResponse)
                .toList();
        return ResponseEntity.ok(list);
    }

    @GetMapping("/received")
    public ResponseEntity<?> getReceivedInvoices(
            @RequestParam(required = false) Long institutionId,
            @RequestParam(required = false) InvoiceStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            Authentication authentication) {
        if (status != null) {
            Pageable pageable = PageRequest.of(page, size);
            Page<InvoiceResponse> result = invoiceService.getReceivedInvoices(status, authentication.getName(), pageable);
            return ResponseEntity.ok(result);
        }
        Long resolvedInstitutionId = resolveInstitutionId(institutionId, authentication);
        List<InvoiceResponse> list = invoiceService.getInvoicesReceivedByInstitution(resolvedInstitutionId)
                .stream()
                .map(invoiceService::mapToResponse)
                .toList();
        return ResponseEntity.ok(list);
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

    @GetMapping("/financial-summary")
    public ResponseEntity<FinancialSummaryResponse> getFinancialSummary(
            @RequestParam(required = false) Instant periodStart,
            @RequestParam(required = false) Instant periodEnd,
            Authentication authentication) {
        Instant end = periodEnd != null ? periodEnd : Instant.now();
        Instant start = periodStart != null ? periodStart : end.minus(90, ChronoUnit.DAYS);
        return ResponseEntity.ok(invoiceService.getFinancialSummary(start, end, authentication.getName()));
    }
    @GetMapping("/{invoiceId}")
    public ResponseEntity<InvoiceResponse> getInvoiceById(@PathVariable Long invoiceId) {
        Invoice invoice = invoiceService.getInvoiceById(invoiceId);
        return ResponseEntity.ok(invoiceService.mapToResponse(invoice));
    }

    @GetMapping("/{invoiceId}/details")
    public ResponseEntity<InvoiceDetailResponse> getInvoiceDetails(
            @PathVariable Long invoiceId,
            Authentication authentication) {
        return ResponseEntity.ok(invoiceService.getInvoiceDetails(invoiceId, authentication.getName()));
    }

    @RequestMapping(value = "/{invoiceId}/issue", method = {RequestMethod.PUT, RequestMethod.PATCH})
    public ResponseEntity<InvoiceResponse> issueInvoice(
            @PathVariable Long invoiceId,
            Authentication authentication) {
        if (authentication != null && authentication.getName() != null) {
            return ResponseEntity.ok(invoiceService.issueInvoice(invoiceId, authentication.getName()));
        }
        return ResponseEntity.ok(invoiceService.mapToResponse(invoiceService.issueInvoice(invoiceId)));
    }

    @RequestMapping(value = "/{invoiceId}/pay", method = {RequestMethod.PUT, RequestMethod.PATCH})
    public ResponseEntity<InvoiceResponse> markInvoiceAsPaid(
            @PathVariable Long invoiceId,
            Authentication authentication) {
        if (authentication != null && authentication.getName() != null) {
            return ResponseEntity.ok(invoiceService.markInvoiceAsPaid(invoiceId, authentication.getName()));
        }
        return ResponseEntity.ok(invoiceService.mapToResponse(invoiceService.markInvoiceAsPaid(invoiceId)));
    }

    @RequestMapping(value = "/{invoiceId}/cancel", method = {RequestMethod.PUT, RequestMethod.PATCH})
    public ResponseEntity<InvoiceResponse> cancelInvoice(
            @PathVariable Long invoiceId,
            Authentication authentication) {
        if (authentication != null && authentication.getName() != null) {
            return ResponseEntity.ok(invoiceService.cancelInvoice(invoiceId, authentication.getName()));
        }
        return ResponseEntity.ok(invoiceService.mapToResponse(invoiceService.cancelInvoice(invoiceId)));
    }

    @GetMapping(value = "/{invoiceId}/pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    public ResponseEntity<byte[]> downloadInvoicePdf(
            @PathVariable Long invoiceId,
            Authentication authentication) {
        InvoiceDetailResponse details =
                invoiceService.getInvoiceDetails(invoiceId, authentication.getName());
        byte[] pdf = invoicePdfExportService.exportToPdf(details);
        String filename = details.getInvoice().getInvoiceNumber() + ".pdf";
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
                .contentType(MediaType.APPLICATION_PDF)
                .body(pdf);
    }

}
