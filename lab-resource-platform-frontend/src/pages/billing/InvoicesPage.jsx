
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import "./InvoicesPage.css";    
import {
  FiFileText,
  FiDownload,
  FiEye,
  FiRefreshCw,
  FiAlertCircle,
  FiCheckCircle,
  FiClock,
  FiX,
} from "react-icons/fi";
import api from "../../services/api";
import { useAuth } from "../../context/AuthContext";

const BASE_URL = "/api/billing/invoices";

function formatDate(value) {
  if (!value) return "-";

  return new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatAmount(value) {
  return Number(value || 0).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  });
}

function StatusBadge({ invoice }) {
  if (invoice.overdue) {
    return (
      <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-700">
        OVERDUE
      </span>
    );
  }

  const styles = {
    DRAFT: "bg-gray-100 text-gray-700",
    ISSUED: "bg-blue-100 text-blue-700",
    PAID: "bg-green-100 text-green-700",
    CANCELLED: "bg-red-100 text-red-700",
  };

  return (
    <span
      className={`rounded-full px-3 py-1 text-xs font-semibold ${
        styles[invoice.status] || styles.DRAFT
      }`}
    >
      {invoice.status || "UNKNOWN"}
    </span>
  );
}

export default function InvoicesPage() {
  const { user } = useAuth();
  const institutionId = user?.institutionId || user?.collegeId;
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState(
    searchParams.get("type") === "received" ? "received" : "issued"
  );

  const [invoices, setInvoices] = useState([]);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [loading, setLoading] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const [downloadError, setDownloadError] = useState("");

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const endpoint =
        tab === "issued"
          ? `${BASE_URL}/issued`
          : `${BASE_URL}/received`;

      const response = await api.get(endpoint, {
        params: institutionId ? { institutionId } : undefined,
      });

      const data = response.data;
      setInvoices(Array.isArray(data) ? data : data?.content || []);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.response?.data?.error ||
          "Unable to load invoices. Please try again."
      );
      setInvoices([]);
    } finally {
      setLoading(false);
    }
  }, [tab, institutionId]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  function changeTab(nextTab) {
    setTab(nextTab);
    setSelectedInvoice(null);
    setSearchParams({ type: nextTab });
  }

  async function openInvoice(invoiceId) {
    setDetailsLoading(true);
    setError("");
    setDownloadError("");

    try {
      const response = await api.get(`${BASE_URL}/${invoiceId}`);
      setSelectedInvoice(response.data);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.response?.data?.error ||
          "Unable to load invoice details."
      );
    } finally {
      setDetailsLoading(false);
    }
  }

  async function downloadPdf() {
    if (!selectedInvoice?.invoice?.id) return;

    setDownloading(true);
    setDownloadError("");

    try {
      const invoice = selectedInvoice.invoice;

      const response = await api.get(
        `${BASE_URL}/${invoice.id}/pdf`,
        { responseType: "blob" }
      );

      const blob = new Blob([response.data], {
        type: "application/pdf",
      });

      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");

      const disposition = response.headers["content-disposition"];
      const match = disposition?.match(/filename="?([^"]+)"?/i);

      link.href = downloadUrl;
      link.download = match?.[1] || `${invoice.invoiceNumber}.pdf`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 1000);
    } catch (err) {
      let message = "Unable to download invoice PDF.";

      if (err.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const parsed = JSON.parse(text);
          message = parsed.message || parsed.error || message;
        } catch {
          // Keep the fallback message.
        }
      } else {
        message =
          err.response?.data?.message ||
          err.response?.data?.error ||
          message;
      }

      setDownloadError(message);
    } finally {
      setDownloading(false);
    }
  }

  function closeDetails() {
    setSelectedInvoice(null);
    setDownloadError("");
  }

  const invoice = selectedInvoice?.invoice;
  const items = selectedInvoice?.items || [];

  return (
    <div className="invoices-page space-y-6 p-4 md:p-6">
      <div className="invoice-header flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">
            Billing & Invoices
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            View invoices, track payment status, and download PDF copies.
          </p>
        </div>

        <button
          onClick={loadInvoices}
          disabled={loading}
          className="flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          <FiRefreshCw className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      <div className="invoice-tabs flex gap-2 border-b border-gray-200">
        <button
          onClick={() => changeTab("issued")}
          className={`border-b-2 px-4 py-3 text-sm font-semibold ${
            tab === "issued"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-gray-500 hover:text-gray-800"
          }`}
        >
          Issued Invoices
        </button>

        <button
          onClick={() => changeTab("received")}
          className={`border-b-2 px-4 py-3 text-sm font-semibold ${
            tab === "received"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-gray-500 hover:text-gray-800"
          }`}
        >
          Received Invoices
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg bg-red-50 p-4 text-sm text-red-700">
          <FiAlertCircle />
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center text-gray-500">
          <FiRefreshCw className="mx-auto mb-3 animate-spin text-2xl" />
          Loading invoices...
        </div>
      ) : invoices.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white py-16 text-center">
          <FiFileText className="mx-auto mb-3 text-4xl text-gray-400" />
          <h3 className="font-semibold text-gray-700">
            No invoices found
          </h3>
          <p className="mt-1 text-sm text-gray-500">
            There are currently no {tab} invoices available.
          </p>
        </div>
      ) : (
        <div className="invoice-table-wrap overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full min-w-[750px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-5 py-4">Invoice Number</th>
                <th className="px-5 py-4">Type</th>
                <th className="px-5 py-4">Due Date</th>
                <th className="px-5 py-4">Total</th>
                <th className="px-5 py-4">Status</th>
                <th className="px-5 py-4">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {invoices.map((item) => (
                <tr key={item.id} className="hover:bg-gray-50">
                  <td className="px-5 py-4 font-semibold text-gray-800">
                    {item.invoiceNumber}
                  </td>
                  <td className="px-5 py-4 text-gray-600">
                    {item.invoiceType || "-"}
                  </td>
                  <td className="px-5 py-4 text-gray-600">
                    {formatDate(item.dueDate)}
                  </td>
                  <td className="px-5 py-4 font-medium text-gray-800">
                    {formatAmount(item.total)}
                  </td>
                  <td className="px-5 py-4">
                    <StatusBadge invoice={item} />
                  </td>
                  <td className="px-5 py-4">
                    <button
                      onClick={() => openInvoice(item.id)}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-50 px-3 py-2 font-medium text-blue-700 hover:bg-blue-100"
                    >
                      <FiEye />
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {detailsLoading && (
        <div className="py-8 text-center text-gray-500">
          Loading invoice details...
        </div>
      )}

      {selectedInvoice && invoice && (
        <div className="invoice-details rounded-xl border border-gray-200 bg-white p-5 shadow-sm md:p-6">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-gray-800">
                Invoice Details
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                {invoice.invoiceNumber}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={downloadPdf}
                disabled={downloading}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FiDownload />
                {downloading ? "Generating PDF..." : "Download PDF"}
              </button>

              <button
                onClick={closeDetails}
                className="rounded-lg border border-gray-300 p-2 text-gray-600 hover:bg-gray-100"
                aria-label="Close invoice details"
              >
                <FiX />
              </button>
            </div>
          </div>

          {downloadError && (
            <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {downloadError}
            </div>
          )}

          <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-lg bg-gray-50 p-4">
              <p className="text-xs text-gray-500">Invoice Number</p>
              <p className="mt-1 font-semibold text-gray-800">
                {invoice.invoiceNumber}
              </p>
            </div>

            <div className="rounded-lg bg-gray-50 p-4">
              <p className="text-xs text-gray-500">Invoice Status</p>
              <div className="mt-2">
                <StatusBadge invoice={invoice} />
              </div>
            </div>

            <div className="rounded-lg bg-gray-50 p-4">
              <p className="text-xs text-gray-500">Invoice Type</p>
              <p className="mt-1 font-semibold text-gray-800">
                {invoice.invoiceType || "-"}
              </p>
            </div>

            <div className="rounded-lg bg-gray-50 p-4">
              <p className="text-xs text-gray-500">Invoice Date</p>
              <p className="mt-1 font-semibold text-gray-800">
                {formatDate(invoice.createdAt)}
              </p>
            </div>

            <div className="rounded-lg bg-gray-50 p-4">
              <p className="text-xs text-gray-500">Due Date</p>
              <p className="mt-1 font-semibold text-gray-800">
                {formatDate(invoice.dueDate)}
              </p>
            </div>

            <div className="rounded-lg bg-gray-50 p-4">
              <p className="text-xs text-gray-500">Issued Date</p>
              <p className="mt-1 font-semibold text-gray-800">
                {formatDate(invoice.issuedAt)}
              </p>
            </div>
          </div>

          <h3 className="mb-3 font-semibold text-gray-800">
            Invoice Items
          </h3>

          <div className="invoice-items-table mb-6 overflow-x-auto rounded-lg border border-gray-200">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-3">Item ID</th>
                  <th className="px-4 py-3">Usage Charge ID</th>
                  <th className="px-4 py-3">Booking ID</th>
                  <th className="px-4 py-3">Equipment ID</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-3">{item.id}</td>
                    <td className="px-4 py-3">{item.usageChargeId}</td>
                    <td className="px-4 py-3">{item.bookingId}</td>
                    <td className="px-4 py-3">{item.equipmentId}</td>
                    <td className="px-4 py-3 text-right font-medium">
                      {formatAmount(item.amount)}
                    </td>
                  </tr>
                ))}

                {items.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-6 text-center text-gray-500"
                    >
                      No invoice items found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="ml-auto max-w-sm space-y-3">
            <div className="flex justify-between text-sm text-gray-600">
              <span>Subtotal</span>
              <span>{formatAmount(invoice.subtotal)}</span>
            </div>

            <div className="flex justify-between text-sm text-gray-600">
              <span>Tax ({invoice.taxPercentage || 0}%)</span>
              <span>{formatAmount(invoice.taxAmount)}</span>
            </div>

            <div className="flex justify-between border-t border-gray-200 pt-3 text-lg font-bold text-gray-900">
              <span>Grand Total</span>
              <span>{formatAmount(invoice.total)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
