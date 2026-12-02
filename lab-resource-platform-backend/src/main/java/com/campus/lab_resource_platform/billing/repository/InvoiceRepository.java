package com.campus.lab_resource_platform.billing.repository;

import com.campus.lab_resource_platform.billing.entity.Invoice;
import com.campus.lab_resource_platform.billing.entity.InvoiceStatus;
import com.campus.lab_resource_platform.billing.entity.InvoiceType;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
public interface InvoiceRepository extends JpaRepository<Invoice, Long> {

    Optional<Invoice> findByInvoiceNumber(String invoiceNumber);

    boolean existsByInvoiceNumber(String invoiceNumber);

    Optional<Invoice> findByOwnerInstitutionIdAndPartnerInstitutionIdAndBillingYearAndBillingMonth(
            Long ownerInstitutionId,
            Long partnerInstitutionId,
            Integer billingYear,
            Integer billingMonth
    );

    List<Invoice> findByOwnerInstitutionIdOrderByCreatedAtDesc(Long ownerInstitutionId);

    List<Invoice> findByPartnerInstitutionIdOrderByCreatedAtDesc(Long partnerInstitutionId);

    List<Invoice> findByOwnerInstitutionIdAndStatusOrderByCreatedAtDesc(Long ownerInstitutionId, InvoiceStatus status);

    List<Invoice> findByStatus(InvoiceStatus status);

    Page<Invoice> findByIssuerInstitutionIdAndStatus(Long institutionId, InvoiceStatus status, Pageable pageable);

    Page<Invoice> findByBilledInstitutionIdAndStatus(Long institutionId, InvoiceStatus status, Pageable pageable);

    Page<Invoice> findByBilledDepartmentIdAndStatus(Long departmentId, InvoiceStatus status, Pageable pageable);

    @Query("""
        SELECT i FROM Invoice i
        WHERE (i.issuerInstitutionId = :institutionId OR i.ownerInstitutionId = :institutionId)
          AND (:status IS NULL OR i.status = :status)
        ORDER BY i.createdAt DESC
        """)
    Page<Invoice> findIssuedInvoices(
            @Param("institutionId") Long institutionId,
            @Param("status") InvoiceStatus status,
            Pageable pageable
    );

    @Query("""
        SELECT i FROM Invoice i
        WHERE (
            i.billedInstitutionId = :institutionId
            OR i.partnerInstitutionId = :institutionId
            OR i.billedDepartmentId IN (
                SELECT d.id FROM Department d
                WHERE d.institutionId = :institutionId
                   OR d.collegeId = :institutionId
            )
        )
        AND (:status IS NULL OR i.status = :status)
        ORDER BY i.createdAt DESC
        """)
    Page<Invoice> findReceivedInvoices(
            @Param("institutionId") Long institutionId,
            @Param("status") InvoiceStatus status,
            Pageable pageable
    );

    @Query("""
        SELECT i FROM Invoice i
        WHERE i.id = :invoiceId
          AND (
              i.issuerInstitutionId = :institutionId
              OR i.ownerInstitutionId = :institutionId
              OR i.billedInstitutionId = :institutionId
              OR i.partnerInstitutionId = :institutionId
          )
        """)
    Optional<Invoice> findAccessibleInvoice(
            @Param("invoiceId") Long invoiceId,
            @Param("institutionId") Long institutionId
    );

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
        SELECT i FROM Invoice i
        WHERE i.id = :invoiceId
        """)
    Optional<Invoice> findByIdForUpdate(@Param("invoiceId") Long invoiceId);

    @Query("""
        SELECT i FROM Invoice i
        WHERE (i.issuerInstitutionId = :institutionId OR i.ownerInstitutionId = :institutionId)
          AND i.invoiceType = :invoiceType
          AND i.periodStart <= :periodEnd
          AND i.periodEnd >= :periodStart
        ORDER BY i.createdAt DESC
        """)
    Page<Invoice> findIssuedInvoicesForPeriod(
            @Param("institutionId") Long institutionId,
            @Param("invoiceType") InvoiceType invoiceType,
            @Param("periodStart") Instant periodStart,
            @Param("periodEnd") Instant periodEnd,
            Pageable pageable
    );

    @Query("""
        SELECT i FROM Invoice i
        WHERE (
            i.billedInstitutionId = :institutionId
            OR i.partnerInstitutionId = :institutionId
            OR i.billedDepartmentId IN (
                SELECT d.id FROM Department d
                WHERE d.institutionId = :institutionId
                   OR d.collegeId = :institutionId
            )
        )
        AND i.periodStart <= :periodEnd
        AND i.periodEnd >= :periodStart
        ORDER BY i.createdAt DESC
        """)
    Page<Invoice> findReceivedInvoicesForPeriod(
            @Param("institutionId") Long institutionId,
            @Param("periodStart") Instant periodStart,
            @Param("periodEnd") Instant periodEnd,
            Pageable pageable
    );

    @Query("""
        SELECT i FROM Invoice i
        WHERE (i.issuerInstitutionId = :institutionId OR i.ownerInstitutionId = :institutionId)
          AND i.periodStart <= :periodEnd
          AND i.periodEnd >= :periodStart
          AND i.status IN :statuses
        """)
    List<Invoice> findIssuedInvoicesForFinancialSummary(
            @Param("institutionId") Long institutionId,
            @Param("periodStart") Instant periodStart,
            @Param("periodEnd") Instant periodEnd,
            @Param("statuses") List<InvoiceStatus> statuses
    );

    @Query("""
        SELECT i FROM Invoice i
        WHERE (
            i.billedInstitutionId = :institutionId
            OR i.partnerInstitutionId = :institutionId
            OR i.billedDepartmentId IN (
                SELECT d.id FROM Department d
                WHERE d.institutionId = :institutionId
                   OR d.collegeId = :institutionId
            )
        )
        AND i.periodStart <= :periodEnd
        AND i.periodEnd >= :periodStart
        AND i.status IN :statuses
        """)
    List<Invoice> findReceivedInvoicesForFinancialSummary(
            @Param("institutionId") Long institutionId,
            @Param("periodStart") Instant periodStart,
            @Param("periodEnd") Instant periodEnd,
            @Param("statuses") List<InvoiceStatus> statuses
    );
}
