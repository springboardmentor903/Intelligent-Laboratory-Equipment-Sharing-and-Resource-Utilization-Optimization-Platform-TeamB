package com.campus.lab_resource_platform.billing.entity;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(
        name = "invoices",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_invoice_number", columnNames = "invoice_number")
        },
        indexes = {
                @Index(name = "idx_invoice_owner", columnList = "owner_institution_id"),
                @Index(name = "idx_invoice_partner", columnList = "partner_institution_id"),
                @Index(name = "idx_invoice_issuer", columnList = "issuer_institution_id"),
                @Index(name = "idx_invoice_billed_institution", columnList = "billed_institution_id"),
                @Index(name = "idx_invoice_department", columnList = "billed_department_id"),
                @Index(name = "idx_invoice_status", columnList = "status"),
                @Index(name = "idx_invoice_period", columnList = "period_start, period_end")
        }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Invoice {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "invoice_number", nullable = false, unique = true, length = 40)
    private String invoiceNumber;

    @Enumerated(EnumType.STRING)
    @Column(name = "invoice_type", length = 30)
    private InvoiceType invoiceType;

    @Column(name = "owner_institution_id")
    private Long ownerInstitutionId;

    @Column(name = "partner_institution_id")
    private Long partnerInstitutionId;

    @Column(name = "issuer_institution_id")
    private Long issuerInstitutionId;

    @Column(name = "billed_institution_id")
    private Long billedInstitutionId;

    @Column(name = "billed_department_id")
    private Long billedDepartmentId;

    @Column(name = "billing_year")
    private Integer billingYear;

    @Column(name = "billing_month")
    private Integer billingMonth;

    @Column(name = "period_start")
    private Instant periodStart;

    @Column(name = "period_end")
    private Instant periodEnd;

    @Column(name = "subtotal", nullable = false, precision = 14, scale = 2)
    private BigDecimal subtotal;

    @Column(name = "tax_percentage", precision = 5, scale = 2)
    private BigDecimal taxPercentage;

    @Column(name = "tax_amount", precision = 14, scale = 2)
    private BigDecimal taxAmount;

    @Column(name = "total", precision = 14, scale = 2)
    private BigDecimal total;

    @Column(name = "total_amount", precision = 14, scale = 2)
    private BigDecimal totalAmount;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @Builder.Default
    private InvoiceStatus status = InvoiceStatus.DRAFT;

    @Column(name = "invoice_date")
    private LocalDate invoiceDate;

    @Column(name = "due_date")
    private LocalDate dueDate;

    @Column(name = "issued_at")
    private Instant issuedAt;

    @Column(name = "paid_at")
    private Instant paidAt;

    @Column(name = "cancelled_at")
    private Instant cancelledAt;

    @Column(name = "created_by")
    private Long createdBy;

    @OneToMany(
            mappedBy = "invoice",
            cascade = CascadeType.ALL,
            orphanRemoval = true
    )
    @Builder.Default
    private List<InvoiceItem> items = new ArrayList<>();

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        createdAt = now;
        updatedAt = now;

        if (status == null) {
            status = InvoiceStatus.DRAFT;
        }
        if (subtotal == null) subtotal = BigDecimal.ZERO;
        if (taxPercentage == null) taxPercentage = BigDecimal.ZERO;
        if (taxAmount == null) taxAmount = BigDecimal.ZERO;
        if (total == null && totalAmount != null) total = totalAmount;
        if (totalAmount == null && total != null) totalAmount = total;
        if (total == null) total = BigDecimal.ZERO;
        if (totalAmount == null) totalAmount = total;

        if (issuerInstitutionId == null && ownerInstitutionId != null) {
            issuerInstitutionId = ownerInstitutionId;
        }
        if (ownerInstitutionId == null && issuerInstitutionId != null) {
            ownerInstitutionId = issuerInstitutionId;
        }
        if (billedInstitutionId == null && partnerInstitutionId != null) {
            billedInstitutionId = partnerInstitutionId;
        }
        if (partnerInstitutionId == null && billedInstitutionId != null) {
            partnerInstitutionId = billedInstitutionId;
        }
        if (invoiceType == null) {
            invoiceType = billedDepartmentId != null ? InvoiceType.INTERNAL_CHARGEBACK : InvoiceType.EXTERNAL;
        }
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = Instant.now();
        if (total == null && totalAmount != null) total = totalAmount;
        if (totalAmount == null && total != null) totalAmount = total;
    }
}
