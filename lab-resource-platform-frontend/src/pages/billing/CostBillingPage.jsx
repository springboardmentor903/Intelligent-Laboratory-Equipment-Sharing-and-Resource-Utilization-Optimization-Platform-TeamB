
import { useEffect, useMemo, useState } from "react";
import {
    FiActivity,
    FiArrowUpRight,
    FiBarChart2,
    FiDownload,
    FiFileText,
    FiRefreshCw,
    FiSearch,
    FiHome,
    FiCreditCard,
    FiX,
} from "react-icons/fi";
import api from "../../services/api";
import InvoiceManagement from "./InvoiceManagement";
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
} from "recharts";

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

const periods = [
    { label: "Last 7 days", value: "LAST_7_DAYS" },
    { label: "Last 30 days", value: "LAST_30_DAYS" },
    { label: "Last 90 days", value: "LAST_90_DAYS" },
    { label: "This year", value: "THIS_YEAR" },
];

const tabs = [
    { id: "usage", label: "Usage Costs", icon: FiActivity },
    { id: "departments", label: "Department Allocation", icon: FiHome },
    { id: "institutions", label: "Inter-Institution Billing", icon: FiArrowUpRight },
    { id: "chargebacks", label: "Chargebacks", icon: FiCreditCard },
    { id: "invoices", label: "Invoices", icon: FiFileText },
];

export default function CostBillingPage() {
    const [activeTab, setActiveTab] = useState("usage");
    const [period, setPeriod] = useState("LAST_30_DAYS");
    const [equipmentData, setEquipmentData] = useState(null);
    const [departmentData, setDepartmentData] = useState(null);
    const [chargesData, setChargesData] = useState(null);
    const [budgets, setBudgets] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [chargeFilter, setChargeFilter] = useState("ALL");
    const [showBudgetForm, setShowBudgetForm] = useState(false);
    const [budgetForm, setBudgetForm] = useState({
        departmentId: "",
        fiscalYear: new Date().getFullYear(),
        allocatedAmount: "",
    });
    const [savingBudget, setSavingBudget] = useState(false);
    const [budgetMessage, setBudgetMessage] = useState("");
    const [chargebacks, setChargebacks] = useState([]);
    const [chargebackLoading, setChargebackLoading] = useState(false);
    const [chargebackError, setChargebackError] = useState("");
    const [chargebackMessage, setChargebackMessage] = useState("");

    const loadData = async () => {
        setLoading(true);
        setError("");

        const results = await Promise.allSettled([
            api.get("/api/billing/analytics/equipment-cost", {
                params: { period },
            }),
            api.get("/api/billing/analytics/department-allocation", {
                params: { period },
            }),
            api.get("/api/billing/charges/institution", {
                params: { page: 0, size: 100 },
            }),
            api.get("/api/billing/budgets", {
                params: { fiscalYear: new Date().getFullYear() },
            }),
        ]);

        if (results[0].status === "fulfilled") {
            setEquipmentData(results[0].value.data);
        }

        if (results[1].status === "fulfilled") {
            setDepartmentData(results[1].value.data);
        }

        if (results[2].status === "fulfilled") {
            setChargesData(results[2].value.data);
        }

        if (results[3].status === "fulfilled") {
            setBudgets(results[3].value.data || []);
        }

        const failed = results.every((result) => result.status === "rejected");
        if (failed) {
            setError(
                "Unable to load billing data. Check that the backend is running and your account has billing access."
            );
        }

        setLoading(false);
    };

    const loadChargebacks = async () => {
        setChargebackLoading(true);
        setChargebackError("");
        setChargebackMessage("");

        try {
            const response = await api.get("/api/billing/chargebacks");
            setChargebacks(Array.isArray(response.data) ? response.data : []);
        } catch (err) {
            setChargebackError(
                err.response?.data?.message || "Unable to load chargebacks."
            );
        } finally {
            setChargebackLoading(false);
        }
    };

    const reviewChargeback = async (id, action) => {
        setChargebackMessage("");
        setChargebackError("");

        try {
            await api.put(`/api/billing/chargebacks/${id}/${action}`);
            setChargebackMessage(
                `Chargeback ${action === "approve" ? "approved" : "rejected"} successfully.`
            );
            await loadChargebacks();
        } catch (err) {
            setChargebackError(
                err.response?.data?.message || `Unable to ${action} chargeback.`
            );
        }
    };

    useEffect(() => {
        loadData();
    }, [period]);

    useEffect(() => {
        if (activeTab === "chargebacks") {
            loadChargebacks();
        }
    }, [activeTab]);

    const charges = chargesData?.charges || [];

    const filteredCharges = useMemo(() => {
        return charges.filter((charge) => {
            const matchesSearch = [
                charge.equipmentName,
                charge.departmentName,
                charge.userName,
                charge.userEmail,
                charge.id,
            ]
                .join(" ")
                .toLowerCase()
                .includes(search.toLowerCase());

            const matchesType =
                chargeFilter === "ALL" || charge.chargeType === chargeFilter;

            const matchesInstitution =
                activeTab !== "institutions" || charge.chargeType === "EXTERNAL";

            return matchesSearch && matchesType && matchesInstitution;
        });
    }, [charges, search, chargeFilter, activeTab]);

    const usageCost = Number(
        equipmentData?.grandTotalUsageCost || 0
    );
    const maintenanceCost = Number(
        equipmentData?.grandTotalMaintenanceCost || 0
    );
    const externalCost = Number(
        equipmentData?.grandTotalExternalCost || 0
    );
    const internalCost = Number(
        equipmentData?.grandTotalInternalCost || 0
    );
    const totalCost = Number(
        equipmentData?.grandTotalUsageCost || 0
    ) + maintenanceCost;

    const handleBudgetSubmit = async (event) => {
        event.preventDefault();
        setSavingBudget(true);
        setBudgetMessage("");

        try {
            await api.post("/api/billing/budgets", {
                departmentId: Number(budgetForm.departmentId),
                fiscalYear: Number(budgetForm.fiscalYear),
                allocatedAmount: Number(budgetForm.allocatedAmount),
            });

            setBudgetMessage("Department budget created successfully.");
            setBudgetForm({
                departmentId: "",
                fiscalYear: new Date().getFullYear(),
                allocatedAmount: "",
            });
            setShowBudgetForm(false);
            loadData();
        } catch (err) {
            setBudgetMessage(
                err.response?.data?.message ||
                "Could not create budget. Check the department ID and permissions."
            );
        } finally {
            setSavingBudget(false);
        }
    };

    const downloadStatement = (chargeList) => {
        const rows = [
            ["Charge ID", "Equipment", "Department", "User", "Type", "Minutes", "Amount", "Date"],
            ...chargeList.map((charge) => [
                charge.id,
                charge.equipmentName || "",
                charge.departmentName || "",
                charge.userName || charge.userEmail || "",
                charge.chargeType || "",
                charge.usedMinutes || 0,
                charge.totalCharge || 0,
                formatDate(charge.createdAt),
            ]),
        ];

        const csv = rows
            .map((row) =>
                row
                    .map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`)
                    .join(",")
            )
            .join("\n");

        const blob = new Blob([csv], {
            type: "text/csv;charset=utf-8;",
        });

        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "laboratory-billing-statement.csv";
        link.click();
        URL.revokeObjectURL(url);
    };

    const renderChargesTable = (data) => (
        <div className="billing-table-wrap">
            <table className="billing-table">
                <thead>
                <tr>
                    <th>Equipment</th>
                    <th>Department</th>
                    <th>User</th>
                    <th>Usage</th>
                    <th>Charge type</th>
                    <th>Amount</th>
                    <th>Date</th>
                </tr>
                </thead>
                <tbody>
                {data.length === 0 ? (
                    <tr>
                        <td colSpan="7" className="billing-empty">
                            No billing records found.
                        </td>
                    </tr>
                ) : (
                    data.map((charge) => (
                        <tr key={charge.id}>
                            <td>
                                <strong>{charge.equipmentName || "Equipment"}</strong>
                                <span className="billing-subtext">
                    {charge.assetTag || `Booking #${charge.bookingId || "—"}`}
                  </span>
                            </td>
                            <td>{charge.departmentName || "Unallocated"}</td>
                            <td>
                                {charge.userName || "—"}
                                <span className="billing-subtext">
                    {charge.userEmail || ""}
                  </span>
                            </td>
                            <td>{charge.usedMinutes || 0} min</td>
                            <td>
                  <span
                      className={`billing-status ${
                          charge.chargeType === "EXTERNAL"
                              ? "external"
                              : charge.chargeType === "INTERNAL"
                                  ? "internal"
                                  : "unassigned"
                      }`}
                  >
                    {charge.chargeType || "UNASSIGNED"}
                  </span>
                            </td>
                            <td className="billing-amount">
                                {money(charge.totalCharge)}
                            </td>
                            <td>{formatDate(charge.createdAt)}</td>
                        </tr>
                    ))
                )}
                </tbody>
            </table>
        </div>
    );

    return (
        <div className="billing-page">
            <div className="billing-header">
                <div>
                    <div className="billing-eyebrow">FINANCE & OPERATIONS</div>
                    <h1>Cost & Billing</h1>
                    <p>
                        Monitor laboratory usage costs, allocate budgets and review
                        institutional charges.
                    </p>
                </div>

                <div className="billing-header-actions">
                    <select
                        className="billing-select"
                        value={period}
                        onChange={(event) => setPeriod(event.target.value)}
                    >
                        {periods.map((item) => (
                            <option key={item.value} value={item.value}>
                                {item.label}
                            </option>
                        ))}
                    </select>

                    <button
                        className="billing-button secondary"
                        onClick={loadData}
                        disabled={loading}
                    >
                        <FiRefreshCw /> Refresh
                    </button>
                </div>
            </div>

            {error && <div className="billing-error">{error}</div>}

            <div className="billing-tabs">
                {tabs.map((tab) => {
                    const Icon = tab.icon;
                    return (
                        <button
                            key={tab.id}
                            className={`billing-tab ${
                                activeTab === tab.id ? "active" : ""
                            }`}
                            onClick={() => {
                                setActiveTab(tab.id);
                                setSearch("");
                                setChargeFilter("ALL");
                            }}
                        >
                            <Icon />
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            {loading ? (
                <div className="billing-loading">
                    <FiRefreshCw className="billing-spinner" />
                    Loading billing information...
                </div>
            ) : (
                <>
                    {activeTab === "usage" && (
                        <>
                            <div className="billing-stat-grid">
                                <div className="billing-stat-card">
                                    <div className="billing-stat-icon blue">
                                        <FiCreditCard />
                                    </div>
                                    <span>Total usage cost</span>
                                    <h2>{money(usageCost)}</h2>
                                    <small>Selected reporting period</small>
                                </div>

                                <div className="billing-stat-card">
                                    <div className="billing-stat-icon teal">
                                        <FiActivity />
                                    </div>
                                    <span>Usage hours</span>
                                    <h2>
                                        {Number(
                                            equipmentData?.grandTotalUsageHours || 0
                                        ).toFixed(1)}
                                        <small className="billing-unit"> hrs</small>
                                    </h2>
                                    <small>Recorded equipment usage</small>
                                </div>

                                <div className="billing-stat-card">
                                    <div className="billing-stat-icon purple">
                                        <FiHome />
                                    </div>
                                    <span>Internal charges</span>
                                    <h2>{money(internalCost)}</h2>
                                    <small>Within the institution</small>
                                </div>

                                <div className="billing-stat-card">
                                    <div className="billing-stat-icon orange">
                                        <FiArrowUpRight />
                                    </div>
                                    <span>External charges</span>
                                    <h2>{money(externalCost)}</h2>
                                    <small>Inter-institution usage</small>
                                </div>
                            </div>

                            <div className="billing-panel">
                                <div className="billing-panel-heading">
                                    <div>
                                        <h3>Equipment cost breakdown</h3>
                                        <p>Cost distribution across laboratory equipment</p>
                                    </div>
                                    <FiBarChart2 className="billing-heading-icon" />
                                </div>

                                {(equipmentData?.items || []).length > 0 && (
                                    <div style={{ width: "100%", height: 260, marginBottom: "1rem" }}>
                                        <ResponsiveContainer width="100%" height="100%">
                                            <BarChart
                                                data={(equipmentData.items || []).slice(0, 8)}
                                                margin={{ top: 10, right: 20, left: 0, bottom: 20 }}
                                            >
                                                <CartesianGrid strokeDasharray="3 3" />
                                                <XAxis dataKey="equipmentName" tick={{ fontSize: 12 }} />
                                                <YAxis />
                                                <Tooltip />
                                                <Legend />
                                                <Bar dataKey="totalUsageCost" name="Usage Cost (₹)" fill="#2563eb" radius={[4, 4, 0, 0]} />
                                                <Bar dataKey="maintenanceCost" name="Maintenance Cost (₹)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </div>
                                )}

                                <div className="billing-cost-summary">
                                    <div>
                                        <span>Usage charges</span>
                                        <strong>{money(usageCost)}</strong>
                                    </div>
                                    <div>
                                        <span>Maintenance costs</span>
                                        <strong>{money(maintenanceCost)}</strong>
                                    </div>
                                    <div>
                                        <span>Total tracked cost</span>
                                        <strong>{money(totalCost)}</strong>
                                    </div>
                                </div>

                                <div className="billing-equipment-list">
                                    {(equipmentData?.items || []).length === 0 ? (
                                        <p className="billing-empty">
                                            No equipment cost records available for this period.
                                        </p>
                                    ) : (
                                        equipmentData.items.map((item) => {
                                            const amount = Number(item.totalUsageCost || 0);
                                            const maximum = Math.max(
                                                ...equipmentData.items.map((x) =>
                                                    Number(x.totalUsageCost || 0)
                                                ),
                                                1
                                            );

                                            return (
                                                <div
                                                    className="billing-equipment-row"
                                                    key={item.equipmentId}
                                                >
                                                    <div className="billing-equipment-info">
                                                        <div>
                                                            <strong>{item.equipmentName}</strong>
                                                            <span>
                                {item.assetTag || "No asset tag"} ·{" "}
                                                                {item.departmentName || "Unassigned"}
                              </span>
                                                        </div>
                                                        <strong>{money(amount)}</strong>
                                                    </div>
                                                    <div className="billing-progress">
                                                        <div
                                                            style={{
                                                                width: `${(amount / maximum) * 100}%`,
                                                            }}
                                                        />
                                                    </div>
                                                    <small>
                                                        {Number(item.usageHours || 0).toFixed(1)} usage
                                                        hours
                                                    </small>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                            </div>

                            <div className="billing-panel">
                                <div className="billing-panel-heading">
                                    <div>
                                        <h3>Recent usage charges</h3>
                                        <p>Recorded equipment billing transactions</p>
                                    </div>
                                    <button
                                        className="billing-button secondary"
                                        onClick={() => downloadStatement(charges)}
                                    >
                                        <FiDownload /> Export CSV
                                    </button>
                                </div>
                                {renderChargesTable(charges.slice(0, 10))}
                            </div>
                        </>
                    )}

                    {activeTab === "departments" && (
                        <>
                            <div className="billing-section-heading">
                                <div>
                                    <h2>Department allocation</h2>
                                    <p>
                                        Understand spending distribution and manage department
                                        budgets.
                                    </p>
                                </div>
                                <button
                                    className="billing-button primary"
                                    onClick={() => {
                                        setBudgetMessage("");
                                        setShowBudgetForm(true);
                                    }}
                                >
                                    <FiCreditCard /> Allocate budget
                                </button>
                            </div>

                            <div className="billing-stat-grid three">
                                <div className="billing-stat-card">
                                    <span>Total department cost</span>
                                    <h2>
                                        {money(departmentData?.grandTotalCost)}
                                    </h2>
                                </div>
                                <div className="billing-stat-card">
                                    <span>Internal allocation</span>
                                    <h2>
                                        {money(departmentData?.grandTotalInternalCost)}
                                    </h2>
                                </div>
                                <div className="billing-stat-card">
                                    <span>External allocation</span>
                                    <h2>
                                        {money(departmentData?.grandTotalExternalCost)}
                                    </h2>
                                </div>
                            </div>

                            <div className="billing-panel">
                                <div className="billing-panel-heading">
                                    <div>
                                        <h3>Department-wise spending</h3>
                                        <p>Share of total laboratory expenditure</p>
                                    </div>
                                </div>

                                {(departmentData?.departments || []).length === 0 ? (
                                    <div className="billing-empty">
                                        No department allocation data available.
                                    </div>
                                ) : (
                                    departmentData.departments.map((department) => (
                                        <div
                                            className="billing-department-row"
                                            key={department.departmentId}
                                        >
                                            <div className="billing-department-top">
                                                <div>
                                                    <strong>{department.departmentName}</strong>
                                                    <span>
                            {department.sessionsCount} usage sessions
                          </span>
                                                </div>
                                                <div className="billing-department-total">
                                                    <strong>{money(department.totalCost)}</strong>
                                                    <span>
                            {Number(
                                department.percentageShare || 0
                            ).toFixed(1)}
                                                        %
                          </span>
                                                </div>
                                            </div>
                                            <div className="billing-progress">
                                                <div
                                                    style={{
                                                        width: `${Math.min(
                                                            100,
                                                            Math.max(0, Number(department.percentageShare || 0))
                                                        )}%`,
                                                    }}
                                                />
                                            </div>
                                            <div className="billing-department-details">
                        <span>
                          Internal: {money(department.internalCost)}
                        </span>
                                                <span>
                          External: {money(department.externalCost)}
                        </span>
                                            </div>
                                        </div>
                                    ))
                                )}

                                {departmentData?.unallocated && (
                                    <div className="billing-unallocated">
                                        <strong>Unallocated usage</strong>
                                        <strong>
                                            {money(departmentData.unallocated.totalCost)}
                                        </strong>
                                    </div>
                                )}
                            </div>

                            <div className="billing-panel">
                                <div className="billing-panel-heading">
                                    <div>
                                        <h3>Department budgets</h3>
                                        <p>Current fiscal year budget status</p>
                                    </div>
                                </div>

                                {budgets.length === 0 ? (
                                    <div className="billing-empty">
                                        No budgets have been configured for this fiscal year.
                                    </div>
                                ) : (
                                    <div className="billing-table-wrap">
                                        <table className="billing-table">
                                            <thead>
                                            <tr>
                                                <th>Department</th>
                                                <th>Allocated</th>
                                                <th>Spent</th>
                                                <th>Remaining</th>
                                                <th>Utilization</th>
                                                <th>Status</th>
                                            </tr>
                                            </thead>
                                            <tbody>
                                            {budgets.map((budget) => (
                                                <tr key={budget.id}>
                                                    <td>
                                                        <strong>{budget.departmentName}</strong>
                                                    </td>
                                                    <td>{money(budget.allocatedAmount)}</td>
                                                    <td>{money(budget.spentAmount)}</td>
                                                    <td>{money(budget.remainingAmount)}</td>
                                                    <td>
                                                        {Number(
                                                            budget.utilizationPercentage || 0
                                                        ).toFixed(1)}
                                                        %
                                                    </td>
                                                    <td>
                              <span className="billing-status internal">
                                {budget.status || "ACTIVE"}
                              </span>
                                                    </td>
                                                </tr>
                                            ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>
                        </>
                    )}

                    {activeTab === "institutions" && (
                        <>
                            <div className="billing-section-heading">
                                <div>
                                    <h2>Inter-institution billing</h2>
                                    <p>
                                        Review external equipment usage charges recorded for
                                        partner institutions.
                                    </p>
                                </div>
                                <button
                                    className="billing-button secondary"
                                    onClick={() =>
                                        downloadStatement(
                                            charges.filter((c) => c.chargeType === "EXTERNAL")
                                        )
                                    }
                                >
                                    <FiDownload /> Export CSV
                                </button>
                            </div>

                            <div className="billing-stat-grid three">
                                <div className="billing-stat-card">
                                    <span>External usage charges</span>
                                    <h2>{money(externalCost)}</h2>
                                    <small>From cost analytics</small>
                                </div>
                                <div className="billing-stat-card">
                                    <span>External transactions</span>
                                    <h2>
                                        {charges.filter((c) => c.chargeType === "EXTERNAL").length}
                                    </h2>
                                    <small>Loaded charge records</small>
                                </div>
                                <div className="billing-stat-card">
                                    <span>Internal usage charges</span>
                                    <h2>{money(internalCost)}</h2>
                                    <small>Within your institution</small>
                                </div>
                            </div>

                            <div className="billing-panel">
                                <div className="billing-panel-heading">
                                    <div>
                                        <h3>External charge records</h3>
                                        <p>Transactions marked as EXTERNAL by the backend</p>
                                    </div>
                                </div>
                                {renderChargesTable(
                                    charges.filter((c) => c.chargeType === "EXTERNAL")
                                )}
                            </div>
                        </>
                    )}

                    {activeTab === "chargebacks" && (
                        <div className="billing-panel">
                            <div className="billing-panel-heading">
                                <div>
                                    <h3>Chargeback Management</h3>
                                    <p>Review usage charges submitted for financial adjustment.</p>
                                </div>
                                <button
                                    className="billing-button secondary"
                                    onClick={loadChargebacks}
                                    disabled={chargebackLoading}
                                >
                                    <FiRefreshCw /> Refresh
                                </button>
                            </div>

                            {chargebackMessage && (
                                <div className="billing-notice">{chargebackMessage}</div>
                            )}
                            {chargebackError && (
                                <div className="billing-error">{chargebackError}</div>
                            )}

                            {chargebackLoading ? (
                                <div className="billing-loading">Loading chargebacks...</div>
                            ) : (
                                <div className="billing-table-wrap">
                                    <table className="billing-table">
                                        <thead>
                                        <tr>
                                            <th>Chargeback ID</th>
                                            <th>Usage Charge ID</th>
                                            <th>Amount</th>
                                            <th>Reason</th>
                                            <th>Requested By</th>
                                            <th>Status</th>
                                            <th>Date</th>
                                            <th>Actions</th>
                                        </tr>
                                        </thead>
                                        <tbody>
                                        {chargebacks.length === 0 ? (
                                            <tr>
                                                <td colSpan="8" className="billing-empty">
                                                    No chargeback records found.
                                                </td>
                                            </tr>
                                        ) : (
                                            chargebacks.map((item) => (
                                                <tr key={item.id}>
                                                    <td>#{item.id}</td>
                                                    <td>#{item.usageChargeId}</td>
                                                    <td className="billing-amount">{money(item.amount)}</td>
                                                    <td>{item.reason || "—"}</td>
                                                    <td>{item.requestedByName || "—"}</td>
                                                    <td>
                                                            <span className={`billing-status ${String(item.status || "").toLowerCase()}`}>
                                                                {item.status || "—"}
                                                            </span>
                                                    </td>
                                                    <td>{formatDate(item.createdAt)}</td>
                                                    <td>
                                                        {item.status === "PENDING" ? (
                                                            <div className="billing-modal-actions">
                                                                <button
                                                                    className="billing-button primary"
                                                                    onClick={() => reviewChargeback(item.id, "approve")}
                                                                >
                                                                    Approve
                                                                </button>
                                                                <button
                                                                    className="billing-button secondary"
                                                                    onClick={() => reviewChargeback(item.id, "reject")}
                                                                >
                                                                    Reject
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            "—"
                                                        )}
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                        </tbody>
                                    </table>
                                </div>
                            )}

                            <div className="billing-statement-total">
                                <span>Total chargebacks</span>
                                <strong>{chargebacks.length}</strong>
                            </div>
                        </div>
                    )}

                    {activeTab === "invoices" && <InvoiceManagement />}

                </>
            )}

            {showBudgetForm && (
                <div
                    className="billing-modal-overlay"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            setShowBudgetForm(false);
                        }
                    }}
                >
                    <div className="billing-modal">
                        <div className="billing-modal-header">
                            <div>
                                <h2>Allocate department budget</h2>
                                <p>Set a spending limit for a department.</p>
                            </div>
                            <button
                                className="billing-icon-button"
                                onClick={() => setShowBudgetForm(false)}
                                aria-label="Close"
                            >
                                <FiX />
                            </button>
                        </div>

                        <form onSubmit={handleBudgetSubmit}>
                            <label>Department ID</label>
                            <input
                                type="number"
                                min="1"
                                required
                                placeholder="Enter department ID"
                                value={budgetForm.departmentId}
                                onChange={(event) =>
                                    setBudgetForm({
                                        ...budgetForm,
                                        departmentId: event.target.value,
                                    })
                                }
                            />

                            <label>Fiscal year</label>
                            <input
                                type="number"
                                min="2020"
                                required
                                value={budgetForm.fiscalYear}
                                onChange={(event) =>
                                    setBudgetForm({
                                        ...budgetForm,
                                        fiscalYear: event.target.value,
                                    })
                                }
                            />

                            <label>Allocated amount (₹)</label>
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                required
                                placeholder="Enter budget amount"
                                value={budgetForm.allocatedAmount}
                                onChange={(event) =>
                                    setBudgetForm({
                                        ...budgetForm,
                                        allocatedAmount: event.target.value,
                                    })
                                }
                            />

                            {budgetMessage && (
                                <div className="billing-form-message">
                                    {budgetMessage}
                                </div>
                            )}

                            <div className="billing-modal-actions">
                                <button
                                    type="button"
                                    className="billing-button secondary"
                                    onClick={() => setShowBudgetForm(false)}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="billing-button primary"
                                    disabled={savingBudget}
                                >
                                    {savingBudget ? "Saving..." : "Create budget"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
