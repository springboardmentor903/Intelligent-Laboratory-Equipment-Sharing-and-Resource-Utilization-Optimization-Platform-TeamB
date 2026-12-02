
package com.campus.lab_resource_platform.billing.service;

import com.campus.lab_resource_platform.billing.dto.InvoiceDetailResponse;
import com.campus.lab_resource_platform.billing.dto.InvoiceItemResponse;
import com.campus.lab_resource_platform.billing.dto.InvoiceResponse;
import com.lowagie.text.*;
import com.lowagie.text.Font;
import com.lowagie.text.pdf.*;

import org.springframework.stereotype.Service;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;

@Service
public class InvoicePdfExportService {

    private static final ZoneId PLATFORM_ZONE =
            ZoneId.of("Asia/Kolkata");

    private static final DateTimeFormatter DATE_FORMAT =
            DateTimeFormatter.ofPattern("dd-MMM-yyyy");

    private static final Color PRIMARY =
            new Color(24, 43, 73);

    private static final Color HEADER =
            new Color(30, 58, 102);

    private static final Color LIGHT =
            new Color(241, 245, 249);

    private static final Font TITLE =
            FontFactory.getFont(FontFactory.HELVETICA_BOLD, 20, PRIMARY);

    private static final Font SECTION =
            FontFactory.getFont(FontFactory.HELVETICA_BOLD, 11, PRIMARY);

    private static final Font NORMAL =
            FontFactory.getFont(FontFactory.HELVETICA, 9, Color.BLACK);

    private static final Font HEADER_FONT =
            FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9, Color.WHITE);

    private static final Font TOTAL_FONT =
            FontFactory.getFont(FontFactory.HELVETICA_BOLD, 11, PRIMARY);

    public byte[] exportToPdf(InvoiceDetailResponse details) {

        try (ByteArrayOutputStream output = new ByteArrayOutputStream()) {

            Document document = new Document(PageSize.A4, 40, 40, 45, 45);

            PdfWriter.getInstance(document, output);
            document.open();

            InvoiceResponse invoice = details.getInvoice();

            Paragraph title = new Paragraph("INVOICE", TITLE);
            title.setAlignment(Element.ALIGN_CENTER);
            document.add(title);

            Paragraph invoiceNumber = new Paragraph(
                    invoice.getInvoiceNumber(), SECTION);
            invoiceNumber.setAlignment(Element.ALIGN_CENTER);
            document.add(invoiceNumber);

            document.add(new Paragraph(" "));

            PdfPTable metadata = new PdfPTable(2);
            metadata.setWidthPercentage(100);
            metadata.setWidths(new float[]{50, 50});

            addInfo(metadata, "Invoice Type",
                    invoice.getInvoiceType());

            addInfo(metadata, "Status",
                    invoice.getStatus());

            addInfo(metadata, "Invoice Date",
                    formatDate(invoice.getCreatedAt()));

            addInfo(metadata, "Due Date",
                    invoice.getDueDate() != null
                            ? invoice.getDueDate().format(DATE_FORMAT)
                            : "-");

            addInfo(metadata, "Billing Period",
                    formatDate(invoice.getPeriodStart())
                            + " to "
                            + formatDate(invoice.getPeriodEnd()));

            addInfo(metadata, "Issuer Institution ID",
                    invoice.getIssuerInstitutionId());

            addInfo(metadata, "Billed Institution ID",
                    invoice.getBilledInstitutionId());

            addInfo(metadata, "Billed Department ID",
                    invoice.getBilledDepartmentId());

            document.add(metadata);
            document.add(new Paragraph(" "));

            Paragraph itemsTitle =
                    new Paragraph("Invoice Items", SECTION);

            itemsTitle.setSpacingBefore(10);
            itemsTitle.setSpacingAfter(8);

            document.add(itemsTitle);

            PdfPTable itemsTable = new PdfPTable(4);
            itemsTable.setWidthPercentage(100);
            itemsTable.setWidths(new float[]{15, 25, 30, 30});
            itemsTable.setHeaderRows(1);

            addHeader(itemsTable, "Item ID");
            addHeader(itemsTable, "Booking ID");
            addHeader(itemsTable, "Equipment ID");
            addHeader(itemsTable, "Amount");

            if (details.getItems() != null) {

                for (InvoiceItemResponse item : details.getItems()) {

                    addCell(itemsTable, item.getId());
                    addCell(itemsTable, item.getBookingId());
                    addCell(itemsTable, item.getEquipmentId());
                    addCell(itemsTable, item.getAmount());
                }
            }

            document.add(itemsTable);
            document.add(new Paragraph(" "));

            PdfPTable totals = new PdfPTable(2);
            totals.setWidthPercentage(55);
            totals.setHorizontalAlignment(Element.ALIGN_RIGHT);
            totals.setWidths(new float[]{60, 40});

            addTotal(totals, "Subtotal", invoice.getSubtotal());
            addTotal(totals,
                    "Tax (" + invoice.getTaxPercentage() + "%)",
                    invoice.getTaxAmount());
            addTotal(totals, "Grand Total", invoice.getTotal());

            document.add(totals);

            document.add(new Paragraph(" "));

            Paragraph footer = new Paragraph(
                    "Generated by Intelligent Laboratory Equipment "
                            + "Sharing Platform",
                    NORMAL);

            footer.setAlignment(Element.ALIGN_CENTER);
            document.add(footer);

            document.close();

            return output.toByteArray();

        } catch (Exception e) {
            throw new RuntimeException(
                    "Failed to generate invoice PDF: " + e.getMessage(), e);
        }
    }

    private void addInfo(PdfPTable table, String label, Object value) {

        PdfPCell cell = new PdfPCell();

        cell.setBackgroundColor(LIGHT);
        cell.setPadding(8);

        cell.addElement(new Paragraph(label, SECTION));
        cell.addElement(new Paragraph(
                value != null ? value.toString() : "-", NORMAL));

        table.addCell(cell);
    }

    private void addHeader(PdfPTable table, String value) {

        PdfPCell cell = new PdfPCell(
                new Phrase(value, HEADER_FONT));

        cell.setBackgroundColor(HEADER);
        cell.setPadding(7);

        table.addCell(cell);
    }

    private void addCell(PdfPTable table, Object value) {

        PdfPCell cell = new PdfPCell(
                new Phrase(value != null ? value.toString() : "-", NORMAL));

        cell.setPadding(7);
        table.addCell(cell);
    }

    private void addTotal(
            PdfPTable table, String label, Object value) {

        PdfPCell labelCell =
                new PdfPCell(new Phrase(label, NORMAL));

        labelCell.setPadding(8);
        table.addCell(labelCell);

        PdfPCell valueCell =
                new PdfPCell(new Phrase(
                        value != null ? value.toString() : "-",
                        TOTAL_FONT));

        valueCell.setPadding(8);
        valueCell.setHorizontalAlignment(Element.ALIGN_RIGHT);

        table.addCell(valueCell);
    }

    private String formatDate(java.time.Instant instant) {

        return instant != null
                ? DATE_FORMAT.format(instant.atZone(PLATFORM_ZONE))
                : "-";
    }
}
