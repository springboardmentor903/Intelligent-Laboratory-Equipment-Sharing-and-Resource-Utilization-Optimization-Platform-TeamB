package com.campus.lab_resource_platform.billing.controller;

import com.campus.lab_resource_platform.billing.dto.FinancialSummaryResponse;
import com.campus.lab_resource_platform.billing.dto.InvoiceDetailResponse;
import com.campus.lab_resource_platform.billing.dto.InvoiceGenerationRequest;
import com.campus.lab_resource_platform.billing.dto.InvoiceItemResponse;
import com.campus.lab_resource_platform.billing.dto.InvoiceResponse;
import com.campus.lab_resource_platform.billing.entity.Invoice;
import com.campus.lab_resource_platform.billing.entity.InvoiceStatus;
import com.campus.lab_resource_platform.billing.service.InvoiceService;
import com.campus.lab_resource_platform.report.dto.ReportDataResponse;
import com.campus.lab_resource_platform.report.dto.ReportType;
import com.campus.lab_resource_platform.report.service.ReportPdfExportService;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/billing/invoices")
public class InvoiceController {

    private final InvoiceService invoiceService;
    private final ReportPdfExportService pdfExportService;

    public InvoiceController(
            InvoiceService invoiceService,
            ReportPdfExportService pdfExportService) {
        this.invoiceService = invoiceService;
        this.pdfExportService = pdfExportService;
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
        if (institutionId != null) {
            List<InvoiceResponse> list = invoiceService.getInvoicesIssuedByInstitution(institutionId)
                    .stream()
                    .map(invoiceService::mapToResponse)
                    .toList();
            return ResponseEntity.ok(list);
        }
        Pageable pageable = PageRequest.of(page, size);
        Page<InvoiceResponse> result = invoiceService.getIssuedInvoices(status, authentication.getName(), pageable);
        return ResponseEntity.ok(result);
    }

    @GetMapping("/received")
    public ResponseEntity<?> getReceivedInvoices(
            @RequestParam(required = false) Long institutionId,
            @RequestParam(required = false) InvoiceStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            Authentication authentication) {
        if (institutionId != null) {
            List<InvoiceResponse> list = invoiceService.getInvoicesReceivedByInstitution(institutionId)
                    .stream()
                    .map(invoiceService::mapToResponse)
                    .toList();
            return ResponseEntity.ok(list);
        }
        Pageable pageable = PageRequest.of(page, size);
        Page<InvoiceResponse> result = invoiceService.getReceivedInvoices(status, authentication.getName(), pageable);
        return ResponseEntity.ok(result);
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

    @GetMapping("/{invoiceId}/pdf")
    public ResponseEntity<byte[]> downloadInvoicePdf(
            @PathVariable Long invoiceId,
            Authentication authentication) {
        InvoiceDetailResponse detail = invoiceService.getInvoiceDetails(invoiceId, authentication.getName());
        InvoiceResponse inv = detail.getInvoice();
        List<InvoiceItemResponse> items = detail.getItems() != null ? detail.getItems() : List.of();

        List<Map<String, Object>> rows = items.stream().map(item -> {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("Description", item.getDescription() != null ? item.getDescription() : ("Charge #" + item.getUsageChargeId()));
            row.put("Minutes", item.getUsedMinutes() != null ? item.getUsedMinutes() : 0);
            row.put("Rate", item.getHourlyRate() != null ? "INR " + item.getHourlyRate() : "-");
            row.put("Amount", "INR " + (item.getAmount() != null ? item.getAmount() : BigDecimal.ZERO));
            return row;
        }).toList();

        ReportDataResponse pdfPayload = ReportDataResponse.builder()
                .reportType(ReportType.PROCUREMENT_COST_ANALYSIS)
                .reportTitle("Invoice " + inv.getInvoiceNumber() + " (" + inv.getStatus() + ")")
                .institutionName("Institution #" + inv.getIssuerInstitutionId())
                .filterPeriodSummary("Due Date: " + (inv.getDueDate() != null ? inv.getDueDate() : "N/A"))
                .generatedBy(authentication.getName())
                .generatedAt(Instant.now())
                .summaryKpis(List.of(
                        ReportDataResponse.KpiSummaryCardDto.builder()
                                .label("Subtotal")
                                .value("INR " + (inv.getSubtotal() != null ? inv.getSubtotal() : BigDecimal.ZERO))
                                .build(),
                        ReportDataResponse.KpiSummaryCardDto.builder()
                                .label("Tax (" + (inv.getTaxPercentage() != null ? inv.getTaxPercentage() : BigDecimal.ZERO) + "%)")
                                .value("INR " + (inv.getTaxAmount() != null ? inv.getTaxAmount() : BigDecimal.ZERO))
                                .build(),
                        ReportDataResponse.KpiSummaryCardDto.builder()
                                .label("Total Amount")
                                .value("INR " + (inv.getTotalAmount() != null ? inv.getTotalAmount() : BigDecimal.ZERO))
                                .build(),
                        ReportDataResponse.KpiSummaryCardDto.builder()
                                .label("Status")
                                .value(inv.getStatus().name())
                                .build()
                ))
                .tableHeaders(List.of("Description", "Minutes", "Rate", "Amount"))
                .rows(rows)
                .build();

        byte[] pdfBytes = pdfExportService.exportToPdf(pdfPayload);
        String filename = "Invoice_" + inv.getInvoiceNumber() + ".pdf";
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
                .contentType(MediaType.APPLICATION_PDF)
                .body(pdfBytes);
    }
}
