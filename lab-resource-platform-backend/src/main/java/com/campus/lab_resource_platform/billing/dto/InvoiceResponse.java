package com.campus.lab_resource_platform.billing.dto;

import com.campus.lab_resource_platform.billing.entity.InvoiceStatus;
import com.campus.lab_resource_platform.billing.entity.InvoiceType;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class InvoiceResponse {

    private Long id;
    private String invoiceNumber;
    private InvoiceType invoiceType;

    private Long ownerInstitutionId;
    private Long partnerInstitutionId;
    private Long issuerInstitutionId;
    private Long billedInstitutionId;
    private Long billedDepartmentId;

    private Integer billingYear;
    private Integer billingMonth;
    private Instant periodStart;
    private Instant periodEnd;

    private BigDecimal subtotal;
    private BigDecimal taxPercentage;
    private BigDecimal taxAmount;
    private BigDecimal total;
    private BigDecimal totalAmount;

    private InvoiceStatus status;

    private LocalDate invoiceDate;
    private LocalDate dueDate;
    private Instant issuedAt;
    private Instant paidAt;
    private Instant cancelledAt;
    private Instant createdAt;

    private boolean overdue;

    private List<InvoiceItemResponse> items;
}
