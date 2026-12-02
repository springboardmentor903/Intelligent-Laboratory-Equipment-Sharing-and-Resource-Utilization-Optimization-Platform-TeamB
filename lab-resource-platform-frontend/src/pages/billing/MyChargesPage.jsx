import { useEffect, useMemo, useState } from "react";
import { FiActivity, FiClock, FiCreditCard, FiDownload, FiRefreshCw } from "react-icons/fi";
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
} from "recharts";
import api from "../../services/api";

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

export default function MyChargesPage() {
    const [charges, setCharges] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const loadMyCharges = async () => {
        setLoading(true);
        setError("");
        try {
            const res = await api.get("/api/billing/charges/my", {
                params: { page: 0, size: 100 },
            });
            const data = res.data;
            setCharges(Array.isArray(data) ? data : data?.content || []);
        } catch (err) {
            setError(err.response?.data?.message || "Unable to load your usage charges.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadMyCharges();
    }, []);

    const summary = useMemo(() => {
        const totalCost = charges.reduce((acc, c) => acc + Number(c.totalCharge || 0), 0);
        const totalMinutes = charges.reduce((acc, c) => acc + Number(c.usedMinutes || 0), 0);
        const byEquipmentMap = {};
        charges.forEach((c) => {
            const name = c.equipmentName || "Equipment";
            byEquipmentMap[name] = (byEquipmentMap[name] || 0) + Number(c.totalCharge || 0);
        });
        const chartData = Object.entries(byEquipmentMap).map(([equipmentName, cost]) => ({
            equipmentName,
            cost,
        }));
        return { totalCost, totalHours: totalMinutes / 60, count: charges.length, chartData };
    }, [charges]);

    const exportCsv = () => {
        const rows = [
            ["Charge ID", "Equipment", "Charge Type", "Minutes", "Amount (INR)", "Date"],
            ...charges.map((c) => [
                c.id,
                c.equipmentName || "",
                c.chargeType || "",
                c.usedMinutes || 0,
                c.totalCharge || 0,
                formatDate(c.createdAt),
            ]),
        ];
        const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "my-equipment-charges.csv";
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div className="billing-page">
            <div className="billing-header">
                <div>
                    <div className="billing-eyebrow">PERSONAL USAGE STATEMENT</div>
                    <h1>My Usage Cost</h1>
                    <p>Review equipment usage duration and associated laboratory charges for your sessions.</p>
                </div>
                <div className="billing-header-actions">
                    <button className="billing-button secondary" onClick={exportCsv} disabled={charges.length === 0}>
                        <FiDownload /> Export CSV
                    </button>
                    <button className="billing-button primary" onClick={loadMyCharges} disabled={loading}>
                        <FiRefreshCw /> Refresh
                    </button>
                </div>
            </div>

            {error && <div className="billing-error">{error}</div>}

            <div className="billing-stat-grid three" style={{ marginBottom: "1.5rem" }}>
                <div className="billing-stat-card">
                    <div className="billing-stat-icon blue"><FiCreditCard /></div>
                    <span>Total Usage Cost</span>
                    <h2>{money(summary.totalCost)}</h2>
                    <small>Across all billed sessions</small>
                </div>
                <div className="billing-stat-card">
                    <div className="billing-stat-icon teal"><FiClock /></div>
                    <span>Total Usage Hours</span>
                    <h2>{summary.totalHours.toFixed(1)} hrs</h2>
                    <small>Billed equipment runtime</small>
                </div>
                <div className="billing-stat-card">
                    <div className="billing-stat-icon purple"><FiActivity /></div>
                    <span>Billed Sessions</span>
                    <h2>{summary.count}</h2>
                    <small>Recorded transactions</small>
                </div>
            </div>

            {summary.chartData.length > 0 && (
                <div className="billing-panel" style={{ marginBottom: "1.5rem" }}>
                    <div className="billing-panel-heading">
                        <div>
                            <h3>Cost by Equipment</h3>
                            <p>Breakdown of your usage charges per resource</p>
                        </div>
                    </div>
                    <div style={{ width: "100%", height: 240 }}>
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={summary.chartData} margin={{ top: 10, right: 20, left: 0, bottom: 20 }}>
                                <CartesianGrid strokeDasharray="3 3" />
                                <XAxis dataKey="equipmentName" tick={{ fontSize: 12 }} />
                                <YAxis />
                                <Tooltip />
                                <Bar dataKey="cost" name="Cost (₹)" fill="#2563eb" radius={[4, 4, 0, 0]} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            )}

            <div className="billing-panel">
                <div className="billing-panel-heading">
                    <div>
                        <h3>Charge History</h3>
                        <p>{charges.length} record(s) found</p>
                    </div>
                </div>
                {loading ? (
                    <div className="billing-loading">Loading your charges...</div>
                ) : (
                    <div className="billing-table-wrap">
                        <table className="billing-table">
                            <thead>
                                <tr>
                                    <th>Equipment</th>
                                    <th>Type</th>
                                    <th>Used Minutes</th>
                                    <th>Amount</th>
                                    <th>Status</th>
                                    <th>Date</th>
                                </tr>
                            </thead>
                            <tbody>
                                {charges.length === 0 ? (
                                    <tr>
                                        <td colSpan="6" className="billing-empty">No usage charges recorded for your account yet.</td>
                                    </tr>
                                ) : (
                                    charges.map((c) => (
                                        <tr key={c.id}>
                                            <td>
                                                <strong>{c.equipmentName || "Equipment"}</strong>
                                                <span className="billing-subtext">{c.assetTag || `Booking #${c.bookingId || "—"}`}</span>
                                            </td>
                                            <td>{c.chargeType || "INTERNAL"}</td>
                                            <td>{c.usedMinutes || 0} min</td>
                                            <td className="billing-amount">{money(c.totalCharge)}</td>
                                            <td>{c.invoiceStatus || "PENDING"}</td>
                                            <td>{formatDate(c.createdAt)}</td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
