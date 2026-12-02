
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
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
import {
    getWorkOrders,
    getMaintenanceSchedules,
    createMaintenanceSchedule,
    activateMaintenanceSchedule,
    deactivateMaintenanceSchedule,
    getDowntimeSummary,
} from "../../services/maintenanceApi";

export default function MaintenanceDashboard() {
    const navigate = useNavigate();

    const [workOrders, setWorkOrders] = useState([]);
    const [schedules, setSchedules] = useState([]);
    const [equipmentList, setEquipmentList] = useState([]);
    const [downtimeSummary, setDowntimeSummary] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [showScheduleForm, setShowScheduleForm] = useState(false);
    const [savingSchedule, setSavingSchedule] = useState(false);
    const [scheduleForm, setScheduleForm] = useState({
        equipmentId: "",
        title: "",
        description: "",
        repeatPeriod: "MONTHLY",
        nextDueDate: new Date().toISOString().slice(0, 10),
    });

    const loadDashboard = async () => {
        try {
            setLoading(true);
            setError("");

            const [ordersRes, schedulesRes, downtimeRes, equipRes] = await Promise.all([
                getWorkOrders({ page: 0, size: 100 }),
                getMaintenanceSchedules({ page: 0, size: 50 }).catch(() => []),
                getDowntimeSummary({ scope: "INSTITUTION", period: "LAST_30_DAYS" }).catch(() => null),
                api.get("/api/equipment").then((r) => r.data).catch(() => []),
            ]);

            setWorkOrders(
                Array.isArray(ordersRes)
                    ? ordersRes
                    : ordersRes.content || []
            );
            setSchedules(
                Array.isArray(schedulesRes)
                    ? schedulesRes
                    : schedulesRes.content || []
            );
            setDowntimeSummary(downtimeRes);
            setEquipmentList(
                Array.isArray(equipRes) ? equipRes : equipRes?.content || []
            );
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "Unable to load maintenance information."
            );
        } finally {
            setLoading(false);
        }
    };

    const handleCreateSchedule = async (e) => {
        e.preventDefault();
        if (!scheduleForm.equipmentId || !scheduleForm.title.trim()) return;
        try {
            setSavingSchedule(true);
            await createMaintenanceSchedule({
                equipmentId: Number(scheduleForm.equipmentId),
                title: scheduleForm.title.trim(),
                description: scheduleForm.description.trim(),
                repeatPeriod: scheduleForm.repeatPeriod,
                nextDueDate: scheduleForm.nextDueDate || undefined,
            });
            setShowScheduleForm(false);
            setScheduleForm({
                equipmentId: "",
                title: "",
                description: "",
                repeatPeriod: "MONTHLY",
                nextDueDate: new Date().toISOString().slice(0, 10),
            });
            await loadDashboard();
        } catch (err) {
            alert(err.response?.data?.message || "Unable to create schedule.");
        } finally {
            setSavingSchedule(false);
        }
    };

    const handleToggleSchedule = async (sched) => {
        try {
            if (sched.active) {
                await deactivateMaintenanceSchedule(sched.id);
            } else {
                await activateMaintenanceSchedule(sched.id);
            }
            await loadDashboard();
        } catch (err) {
            alert(err.response?.data?.message || "Unable to update schedule status.");
        }
    };

    useEffect(() => {
        loadDashboard();
    }, []);

    const countStatus = (status) =>
        workOrders.filter(order => order.status === status).length;

    const statistics = [
        {
            title: "Total Work Orders",
            value: workOrders.length,
            color: "blue",
            icon: "📋"
        },
        {
            title: "Open",
            value: countStatus("OPEN"),
            color: "orange",
            icon: "📂"
        },
        {
            title: "Assigned",
            value: countStatus("ASSIGNED"),
            color: "purple",
            icon: "👨‍🔧"
        },
        {
            title: "In Progress",
            value: countStatus("IN_PROGRESS"),
            color: "yellow",
            icon: "⚙️"
        },
        {
            title: "Completed",
            value: countStatus("COMPLETED"),
            color: "green",
            icon: "✅"
        }
    ];

    if (loading) {
        return (
            <div className="maintenance-page">
                Loading maintenance dashboard...
            </div>
        );
    }

    return (
        <div className="maintenance-page">

            <div className="maintenance-page-header">
                <div>
                    <h1>Maintenance Dashboard</h1>
                    <p>
                        Monitor equipment maintenance and service activities.
                    </p>
                </div>

                <button
                    className="maintenance-primary-btn"
                    onClick={loadDashboard}
                >
                    Refresh Dashboard
                </button>
            </div>

            {error && (
                <div className="maintenance-error">
                    {error}
                    <button onClick={loadDashboard}>Retry</button>
                </div>
            )}

            {!error && (
                <>
                    <div className="maintenance-dashboard-stats">

                        {statistics.map((item) => (
                            <div
                                className="maintenance-dashboard-stat-card"
                                key={item.title}
                            >
                                <div className="maintenance-dashboard-stat-top">
                                    <span>{item.title}</span>
                                    <span className="maintenance-dashboard-icon">
                                        {item.icon}
                                    </span>
                                </div>

                                <h2>{item.value}</h2>
                            </div>
                        ))}

                    </div>

                    <div className="maintenance-quick-actions">

                        <h2>Quick Actions</h2>

                        <div className="maintenance-action-grid">

                            <button
                                className="maintenance-action-card"
                                onClick={() =>
                                    navigate("/dashboard/maintenance/work-orders")
                                }
                            >
                                <span>📋</span>
                                <h3>View Work Orders</h3>
                                <p>View and manage all maintenance work orders.</p>
                            </button>

                            <button
                                className="maintenance-action-card"
                                onClick={() =>
                                    navigate("/dashboard/maintenance/work-orders/new")
                                }
                            >
                                <span>➕</span>
                                <h3>Create Work Order</h3>
                                <p>Create a new equipment maintenance task.</p>
                            </button>

                            <button
                                className="maintenance-action-card"
                                onClick={() =>
                                    navigate("/dashboard/maintenance/requests")
                                }
                            >
                                <span>🔧</span>
                                <h3>Maintenance Requests</h3>
                                <p>Review and track equipment maintenance requests.</p>
                            </button>

                        </div>
                    </div>

                    <div className="maintenance-table-card">

                        <div className="maintenance-section-header">
                            <div>
                                <h2>Recent Work Orders</h2>
                                <p>Latest maintenance activities.</p>
                            </div>

                            <button
                                className="maintenance-refresh-btn"
                                onClick={() =>
                                    navigate("/dashboard/maintenance/work-orders")
                                }
                            >
                                View All
                            </button>
                        </div>

                        {workOrders.length === 0 ? (
                            <div className="maintenance-empty">
                                <h3>No Work Orders Yet</h3>
                                <p>
                                    Create a work order to begin managing
                                    equipment maintenance.
                                </p>
                            </div>
                        ) : (
                            <div className="maintenance-table-wrapper">
                                <table className="maintenance-table">
                                    <thead>
                                    <tr>
                                        <th>Work Order</th>
                                        <th>Equipment</th>
                                        <th>Priority</th>
                                        <th>Status</th>
                                        <th>Action</th>
                                    </tr>
                                    </thead>

                                    <tbody>
                                    {[...workOrders]
                                        .sort((a, b) =>
                                            new Date(b.createdAt || 0) -
                                            new Date(a.createdAt || 0)
                                        )
                                        .slice(0, 5)
                                        .map(order => (
                                            <tr key={order.id}>
                                                <td>
                                                    <strong>
                                                        {order.workOrderNumber}
                                                    </strong>
                                                    <br />
                                                    {order.title}
                                                </td>

                                                <td>
                                                    {order.equipmentName || "N/A"}
                                                </td>

                                                <td>
                                                    {order.priority}
                                                </td>

                                                <td>
                                                        <span>
                                                            {(order.status || "")
                                                                .replaceAll("_", " ")}
                                                        </span>
                                                </td>

                                                <td>
                                                    <button
                                                        className="maintenance-refresh-btn"
                                                        onClick={() =>
                                                            navigate(
                                                                `/dashboard/maintenance/work-orders/${order.id}`
                                                            )
                                                        }
                                                    >
                                                        View
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>

                    {downtimeSummary && (
                        <div className="maintenance-table-card" style={{ marginTop: "1.5rem" }}>
                            <div className="maintenance-section-header">
                                <div>
                                    <h2>Downtime & Cost Analytics (Last 30 Days)</h2>
                                    <p>
                                        Total Open-Hours Lost: <strong>{downtimeSummary.openHoursDowntimeMinutes ?? 0} mins</strong> ({(downtimeSummary.openHoursLostPercentage ?? 0).toFixed(1)}%) | Avg/Order: {(downtimeSummary.averageDowntimeMinutesPerOrder ?? 0).toFixed(1)} mins
                                    </p>
                                </div>
                            </div>
                            {downtimeSummary.equipmentDowntimes?.length > 0 ? (
                                <div style={{ width: "100%", height: 260 }}>
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart
                                            data={downtimeSummary.equipmentDowntimes.slice(0, 8)}
                                            margin={{ top: 10, right: 20, left: 0, bottom: 20 }}
                                        >
                                            <CartesianGrid strokeDasharray="3 3" />
                                            <XAxis dataKey="equipmentName" tick={{ fontSize: 12 }} />
                                            <YAxis />
                                            <Tooltip />
                                            <Bar dataKey="openHoursDowntimeMinutes" name="Open-Hours Downtime (min)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                                            <Bar dataKey="maintenanceCost" name="Maintenance Cost (₹)" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                            ) : (
                                <p>No recorded equipment downtime in the selected period.</p>
                            )}
                        </div>
                    )}

                    <div className="maintenance-table-card" style={{ marginTop: "1.5rem" }}>
                        <div className="maintenance-section-header">
                            <div>
                                <h2>Preventive Maintenance Schedules</h2>
                                <p>Automated recurring maintenance plans and next due dates.</p>
                            </div>
                            <button
                                className="maintenance-primary-btn"
                                onClick={() => setShowScheduleForm(!showScheduleForm)}
                            >
                                {showScheduleForm ? "Cancel" : "+ New Schedule"}
                            </button>
                        </div>

                        {showScheduleForm && (
                            <form
                                onSubmit={handleCreateSchedule}
                                style={{
                                    padding: "1rem",
                                    marginBottom: "1rem",
                                    border: "1px solid #e2e8f0",
                                    borderRadius: "8px",
                                    display: "grid",
                                    gap: "0.75rem",
                                }}
                            >
                                <label>Equipment</label>
                                <select
                                    value={scheduleForm.equipmentId}
                                    onChange={(e) => setScheduleForm({ ...scheduleForm, equipmentId: e.target.value })}
                                    required
                                >
                                    <option value="">Select equipment</option>
                                    {equipmentList.map((eq) => (
                                        <option key={eq.id} value={eq.id}>
                                            {eq.name} ({eq.assetTag})
                                        </option>
                                    ))}
                                </select>
                                <label>Schedule Title</label>
                                <input
                                    type="text"
                                    value={scheduleForm.title}
                                    onChange={(e) => setScheduleForm({ ...scheduleForm, title: e.target.value })}
                                    placeholder="Monthly Laser Optical Alignment"
                                    required
                                />
                                <label>Repeat Frequency</label>
                                <select
                                    value={scheduleForm.repeatPeriod}
                                    onChange={(e) => setScheduleForm({ ...scheduleForm, repeatPeriod: e.target.value })}
                                >
                                    <option value="DAILY">DAILY</option>
                                    <option value="WEEKLY">WEEKLY</option>
                                    <option value="BIWEEKLY">BIWEEKLY</option>
                                    <option value="MONTHLY">MONTHLY</option>
                                    <option value="QUARTERLY">QUARTERLY</option>
                                    <option value="SEMI_ANNUALLY">SEMI_ANNUALLY</option>
                                    <option value="ANNUALLY">ANNUALLY</option>
                                </select>
                                <label>Next Due Date</label>
                                <input
                                    type="date"
                                    value={scheduleForm.nextDueDate}
                                    onChange={(e) => setScheduleForm({ ...scheduleForm, nextDueDate: e.target.value })}
                                />
                                <label>Description</label>
                                <input
                                    type="text"
                                    value={scheduleForm.description}
                                    onChange={(e) => setScheduleForm({ ...scheduleForm, description: e.target.value })}
                                    placeholder="Inspection checklist notes..."
                                />
                                <button type="submit" className="maintenance-primary-btn" disabled={savingSchedule}>
                                    {savingSchedule ? "Creating..." : "Create Schedule"}
                                </button>
                            </form>
                        )}

                        {schedules.length === 0 ? (
                            <p>No preventive maintenance schedules configured yet.</p>
                        ) : (
                            <div className="maintenance-table-wrapper">
                                <table className="maintenance-table">
                                    <thead>
                                        <tr>
                                            <th>Title</th>
                                            <th>Equipment</th>
                                            <th>Frequency</th>
                                            <th>Next Due</th>
                                            <th>Status</th>
                                            <th>Action</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {schedules.map((sched) => (
                                            <tr key={sched.id}>
                                                <td><strong>{sched.title}</strong></td>
                                                <td>{sched.equipmentName || `#${sched.equipmentId}`}</td>
                                                <td>{sched.repeatPeriod}</td>
                                                <td>{sched.nextDueDate || "N/A"}</td>
                                                <td>
                                                    <span>{sched.active ? (sched.status || "ACTIVE") : "INACTIVE"}</span>
                                                </td>
                                                <td>
                                                    <button
                                                        className="maintenance-refresh-btn"
                                                        onClick={() => handleToggleSchedule(sched)}
                                                    >
                                                        {sched.active ? "Deactivate" : "Activate"}
                                                    </button>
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

        </div>
    );
}
