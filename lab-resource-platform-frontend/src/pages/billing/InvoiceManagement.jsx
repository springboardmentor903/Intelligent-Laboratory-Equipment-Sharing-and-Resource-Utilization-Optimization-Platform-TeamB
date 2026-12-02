
import { useEffect, useState } from "react";
import {
    FiFileText,
    FiRefreshCw,
    FiSend,
    FiCheckCircle,
    FiXCircle,
    FiEye,
} from "react-icons/fi";

import api from "../../services/api";
import { useAuth } from "../../context/AuthContext";

const money = (value) =>
    new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
    }).format(Number(value || 0));

const formatDate = (value) =>
    value
        ? new Date(value).toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
        })
        : "—";

const getInitialPeriod = () => {
    const date = new Date();
    date.setMonth(date.getMonth() - 1);

    return {
        year: date.getFullYear(),
        month: date.getMonth() + 1,
    };
};

export default function InvoiceManagement() {
    const { user } = useAuth();

    const institutionId = user?.institutionId || user?.collegeId;

    const initialPeriod = getInitialPeriod();

    const [view, setView] = useState("issued");
    const [invoices, setInvoices] = useState([]);
    const [financialSummary, setFinancialSummary] = useState(null);
    const [selectedInvoice, setSelectedInvoice] = useState(null);

    const [year, setYear] = useState(initialPeriod.year);
    const [month, setMonth] = useState(initialPeriod.month);

    const [loading, setLoading] = useState(false);
    const [generating, setGenerating] = useState(false);
    const [actionLoading, setActionLoading] = useState(false);

    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    const loadInvoices = async () => {
        if (!institutionId) {
            setError("Your account does not have an institution ID.");
            return;
        }

        setLoading(true);
        setError("");

        try {
            const endpoint =
                view === "issued"
                    ? "/api/billing/invoices/issued"
                    : "/api/billing/invoices/received";

            const [response, summaryRes] = await Promise.all([
                api.get(endpoint, { params: { institutionId } }),
                api.get("/api/billing/invoices/financial-summary").catch(() => ({ data: null })),
            ]);

            setInvoices(
                Array.isArray(response.data) ? response.data : []
            );
            setFinancialSummary(summaryRes?.data || null);
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "Unable to load invoices. Check your billing access."
            );
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadInvoices();
    }, [view, institutionId]);

    const generateInvoices = async () => {
        if (!institutionId) {
            setError("Institution ID is unavailable.");
            return;
        }

        setGenerating(true);
        setError("");
        setMessage("");

        try {
            const response = await api.post(
                "/api/billing/invoices/generate",
                null,
                {
                    params: {
                        ownerInstitutionId: institutionId,
                        year: Number(year),
                        month: Number(month),
                    },
                }
            );

            const generated = response.data || [];

            setMessage(
                generated.length > 0
                    ? `${generated.length} invoice(s) generated successfully.`
                    : "No new invoices were generated for this billing period."
            );

            setView("issued");
            await loadInvoices();
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "Unable to generate invoices."
            );
        } finally {
            setGenerating(false);
        }
    };

    const performAction = async (invoiceId, action) => {
        const actionLabels = {
            issue: "issue this invoice",
            pay: "mark this invoice as paid",
            cancel: "cancel this draft invoice",
        };

        if (!window.confirm(`Are you sure you want to ${actionLabels[action]}?`)) {
            return;
        }

        setActionLoading(true);
        setError("");
        setMessage("");

        try {
            await api.put(
                `/api/billing/invoices/${invoiceId}/${action}`
            );

            setMessage(
                action === "pay"
                    ? "Invoice marked as paid successfully."
                    : action === "issue"
                        ? "Invoice issued successfully."
                        : "Invoice cancelled successfully."
            );

            if (selectedInvoice?.id === invoiceId) {
                const updated = await api.get(
                    `/api/billing/invoices/${invoiceId}`
                );
                setSelectedInvoice(updated.data);
            }

            await loadInvoices();
        } catch (err) {
            setError(
                err.response?.data?.message ||
                `Unable to ${action} invoice.`
            );
        } finally {
            setActionLoading(false);
        }
    };

    const openInvoice = async (invoiceId) => {
        setError("");

        try {
            const response = await api.get(
                `/api/billing/invoices/${invoiceId}`
            );

            setSelectedInvoice(response.data);
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "Unable to load invoice details."
            );
        }
    };

    const closeInvoice = () => {
        setSelectedInvoice(null);
    };

    const statusClass = (status) =>
        String(status || "").toLowerCase();

    return (
        <div>
            <div className="billing-section-heading">
                <div>
                    <h2>Invoice Management</h2>
                    <p>
                        Generate, manage and track monthly
                        inter-institution invoices.
                    </p>
                </div>

                <button
                    className="billing-button secondary"
                    onClick={loadInvoices}
                    disabled={loading}
                >
                    <FiRefreshCw /> Refresh
                </button>
            </div>

            {error && (
                <div className="billing-error">{error}</div>
            )}

            {message && (
                <div className="billing-notice">{message}</div>
            )}

            {/* Monthly invoice generation */}
            <div className="billing-panel">
                <div className="billing-panel-heading">
                    <div>
                        <h3>Generate Monthly Invoices</h3>
                        <p>
                            Create consolidated invoices for external
                            equipment usage.
                        </p>
                    </div>
                    <FiFileText className="billing-heading-icon" />
                </div>

                <div className="billing-toolbar">
                    <select
                        className="billing-select"
                        value={month}
                        onChange={(e) => setMonth(e.target.value)}
                    >
                        {Array.from({ length: 12 }, (_, index) => (
                            <option
                                key={index + 1}
                                value={index + 1}
                            >
                                {new Date(2000, index, 1).toLocaleString(
                                    "en-IN",
                                    { month: "long" }
                                )}
                            </option>
                        ))}
                    </select>

                    <select
                        className="billing-select"
                        value={year}
                        onChange={(e) => setYear(e.target.value)}
                    >
                        {Array.from(
                            { length: 6 },
                            (_, index) => initialPeriod.year - 3 + index
                        ).map((item) => (
                            <option key={item} value={item}>
                                {item}
                            </option>
                        ))}
                    </select>

                    <button
                        className="billing-button primary"
                        onClick={generateInvoices}
                        disabled={generating || !institutionId}
                    >
                        <FiFileText />
                        {generating
                            ? "Generating..."
                            : "Generate Invoices"}
                    </button>
                </div>
            </div>

            {/* Financial Summary KPI Cards */}
            {financialSummary && (
                <div className="billing-stat-grid" style={{ marginBottom: "1.25rem" }}>
                    <div className="billing-stat-card">
                        <span>Total Issued</span>
                        <h2>{money(financialSummary.totalIssuedAmount)}</h2>
                        <small>Paid: {money(financialSummary.paidIssuedAmount)}</small>
                    </div>
                    <div className="billing-stat-card">
                        <span>Outstanding Receivable</span>
                        <h2>{money(financialSummary.outstandingIssuedAmount)}</h2>
                        <small>Overdue: {money(financialSummary.overdueIssuedAmount)}</small>
                    </div>
                    <div className="billing-stat-card">
                        <span>Received Invoices</span>
                        <h2>{money(financialSummary.totalReceivedAmount)}</h2>
                        <small>Outstanding: {money(financialSummary.outstandingReceivedAmount)}</small>
                    </div>
                    <div className="billing-stat-card">
                        <span>Pending Uninvoiced</span>
                        <h2>{money(financialSummary.pendingUninvoicedCharges)}</h2>
                        <small>Eligible usage charges</small>
                    </div>
                </div>
            )}

            {/* Issued and received tabs */}
            <div className="billing-tabs">
                <button
                    className={`billing-tab ${
                        view === "issued" ? "active" : ""
                    }`}
                    onClick={() => {
                        setView("issued");
                        setSelectedInvoice(null);
                        setMessage("");
                    }}
                >
                    <FiSend />
                    Issued Invoices
                </button>

                <button
                    className={`billing-tab ${
                        view === "received" ? "active" : ""
                    }`}
                    onClick={() => {
                        setView("received");
                        setSelectedInvoice(null);
                        setMessage("");
                    }}
                >
                    <FiFileText />
                    Received Invoices
                </button>
            </div>

            {/* Invoice list */}
            <div className="billing-panel">
                <div className="billing-panel-heading">
                    <div>
                        <h3>
                            {view === "issued"
                                ? "Invoices Issued by Your Institution"
                                : "Invoices Received by Your Institution"}
                        </h3>
                        <p>
                            {invoices.length} invoice(s) found
                        </p>
                    </div>
                </div>

                {loading ? (
                    <div className="billing-loading">
                        <FiRefreshCw className="billing-spinner" />
                        Loading invoices...
                    </div>
                ) : (
                    <div className="billing-table-wrap">
                        <table className="billing-table">
                            <thead>
                            <tr>
                                <th>Invoice Number</th>
                                <th>Billing Period</th>
                                <th>Invoice Date</th>
                                <th>Due Date</th>
                                <th>Amount</th>
                                <th>Status</th>
                                <th>Actions</th>
                            </tr>
                            </thead>

                            <tbody>
                            {invoices.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan="7"
                                        className="billing-empty"
                                    >
                                        No invoices found.
                                    </td>
                                </tr>
                            ) : (
                                invoices.map((invoice) => (
                                    <tr key={invoice.id}>
                                        <td>
                                            <strong>
                                                {invoice.invoiceNumber}
                                            </strong>
                                        </td>

                                        <td>
                                            {String(
                                                invoice.billingMonth
                                            ).padStart(2, "0")}
                                            /{invoice.billingYear}
                                        </td>

                                        <td>
                                            {formatDate(invoice.invoiceDate)}
                                        </td>

                                        <td>
                                            {formatDate(invoice.dueDate)}
                                        </td>

                                        <td className="billing-amount">
                                            {money(invoice.totalAmount)}
                                        </td>

                                        <td>
                                                <span
                                                    className={`billing-status ${statusClass(
                                                        invoice.status
                                                    )}`}
                                                >
                                                    {invoice.status}
                                                </span>
                                        </td>

                                        <td>
                                            <div className="billing-modal-actions">
                                                <button
                                                    className="billing-button secondary"
                                                    onClick={() =>
                                                        openInvoice(invoice.id)
                                                    }
                                                    title="View invoice"
                                                >
                                                    <FiEye />
                                                </button>

                                                <button
                                                    className="billing-button secondary"
                                                    title="Download PDF"
                                                    onClick={async () => {
                                                        try {
                                                            const res = await api.get(`/api/billing/invoices/${invoice.id}/pdf`, {
                                                                responseType: "blob",
                                                            });
                                                            const url = window.URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
                                                            const a = document.createElement("a");
                                                            a.href = url;
                                                            a.download = `${invoice.invoiceNumber || `invoice-${invoice.id}`}.pdf`;
                                                            a.click();
                                                            window.URL.revokeObjectURL(url);
                                                        } catch (err) {
                                                            setError(err.response?.data?.message || "Failed to download PDF.");
                                                        }
                                                    }}
                                                >
                                                    <FiFileText /> PDF
                                                </button>

                                                {view === "issued" &&
                                                    invoice.status === "DRAFT" && (
                                                        <>
                                                            <button
                                                                className="billing-button primary"
                                                                disabled={actionLoading}
                                                                onClick={() =>
                                                                    performAction(
                                                                        invoice.id,
                                                                        "issue"
                                                                    )
                                                                }
                                                            >
                                                                <FiSend />
                                                                Issue
                                                            </button>

                                                            <button
                                                                className="billing-button secondary"
                                                                disabled={actionLoading}
                                                                onClick={() =>
                                                                    performAction(
                                                                        invoice.id,
                                                                        "cancel"
                                                                    )
                                                                }
                                                            >
                                                                <FiXCircle />
                                                                Cancel
                                                            </button>
                                                        </>
                                                    )}

                                                {view === "received" &&
                                                    ["ISSUED", "OVERDUE"].includes(
                                                        invoice.status
                                                    ) && (
                                                        <button
                                                            className="billing-button primary"
                                                            disabled={actionLoading}
                                                            onClick={() =>
                                                                performAction(
                                                                    invoice.id,
                                                                    "pay"
                                                                )
                                                            }
                                                        >
                                                            <FiCheckCircle />
                                                            Mark Paid
                                                        </button>
                                                    )}
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                            </tbody>
                        </table>
                    </div>
                )}

                <div className="billing-statement-total">
                    <span>Total displayed invoice amount</span>
                    <strong>
                        {money(
                            invoices.reduce(
                                (sum, invoice) =>
                                    sum + Number(invoice.totalAmount || 0),
                                0
                            )
                        )}
                    </strong>
                </div>
            </div>

            {/* Invoice detail view */}
            {selectedInvoice && (
                <div className="billing-modal-overlay">
                    <div className="billing-modal">
                        <div className="billing-modal-header">
                            <div>
                                <h2>
                                    {selectedInvoice.invoiceNumber}
                                </h2>
                                <p>Invoice details and usage breakdown</p>
                            </div>

                            <button
                                className="billing-icon-button"
                                onClick={closeInvoice}
                                aria-label="Close invoice"
                            >
                                ×
                            </button>
                        </div>

                        <div className="billing-cost-summary">
                            <div>
                                <span>Invoice amount</span>
                                <strong>
                                    {money(selectedInvoice.totalAmount)}
                                </strong>
                            </div>

                            <div>
                                <span>Status</span>
                                <strong>
                                    {selectedInvoice.status}
                                </strong>
                            </div>
                        </div>

                        <p>
                            <strong>Billing period:</strong>{" "}
                            {selectedInvoice.billingMonth}/
                            {selectedInvoice.billingYear}
                        </p>

                        <p>
                            <strong>Invoice date:</strong>{" "}
                            {formatDate(selectedInvoice.invoiceDate)}
                        </p>

                        <p>
                            <strong>Due date:</strong>{" "}
                            {formatDate(selectedInvoice.dueDate)}
                        </p>

                        <h3>Invoice Items</h3>

                        <div className="billing-table-wrap">
                            <table className="billing-table">
                                <thead>
                                <tr>
                                    <th>Description</th>
                                    <th>Minutes</th>
                                    <th>Hourly Rate</th>
                                    <th>Amount</th>
                                </tr>
                                </thead>

                                <tbody>
                                {(selectedInvoice.items || []).map(
                                    (item) => (
                                        <tr key={item.id}>
                                            <td>{item.description}</td>
                                            <td>
                                                {item.usedMinutes}
                                            </td>
                                            <td>
                                                {money(item.hourlyRate)}
                                            </td>
                                            <td className="billing-amount">
                                                {money(item.amount)}
                                            </td>
                                        </tr>
                                    )
                                )}

                                {(selectedInvoice.items || []).length === 0 && (
                                    <tr>
                                        <td
                                            colSpan="4"
                                            className="billing-empty"
                                        >
                                            No invoice items available.
                                        </td>
                                    </tr>
                                )}
                                </tbody>
                            </table>
                        </div>

                        <div className="billing-statement-total">
                            <span>Total</span>
                            <strong>
                                {money(selectedInvoice.totalAmount)}
                            </strong>
                        </div>

                        <div className="billing-modal-actions">
                            <button
                                className="billing-button secondary"
                                onClick={closeInvoice}
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
