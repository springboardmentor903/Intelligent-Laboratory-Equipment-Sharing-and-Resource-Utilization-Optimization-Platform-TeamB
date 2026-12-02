package com.campus.lab_resource_platform.billing.entity;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(
        name = "invoice_items",
        uniqueConstraints = {
                @UniqueConstraint(
                        name = "uk_invoice_item_usage_charge",
                        columnNames = "usage_charge_id"
                )
        },
        indexes = {
                @Index(name = "idx_invoice_item_invoice", columnList = "invoice_id")
        }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class InvoiceItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "invoice_id", nullable = false)
    private Invoice invoice;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "usage_charge_id", nullable = false, unique = true)
    private UsageCharge usageCharge;

    @Column(length = 500)
    private String description;

    @Column(name = "used_minutes")
    private Integer usedMinutes;

    @Column(name = "hourly_rate", precision = 12, scale = 2)
    private BigDecimal hourlyRate;

    @Column(name = "amount", nullable = false, precision = 14, scale = 2)
    private BigDecimal amount;

    @Column(name = "created_at")
    private Instant createdAt;

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) {
            createdAt = Instant.now();
        }
        if (usageCharge != null) {
            if (usedMinutes == null) {
                usedMinutes = usageCharge.getUsedMinutes() != null ? usageCharge.getUsedMinutes() : 0;
            }
            if (hourlyRate == null) {
                hourlyRate = usageCharge.getHourlyRateSnapshot() != null
                        ? usageCharge.getHourlyRateSnapshot()
                        : BigDecimal.ZERO;
            }
            if (description == null) {
                String eqName = usageCharge.getEquipment() != null
                        ? usageCharge.getEquipment().getName()
                        : "Equipment";
                Long bookingId = usageCharge.getBooking() != null
                        ? usageCharge.getBooking().getId()
                        : null;
                description = bookingId != null
                        ? "Equipment usage: " + eqName + " (Booking #" + bookingId + ")"
                        : "Equipment usage: " + eqName;
            }
        }
    }
}
