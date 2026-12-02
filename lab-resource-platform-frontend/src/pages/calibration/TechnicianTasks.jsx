
import React, { useCallback, useEffect, useMemo, useState } from "react";
import api from "../../services/api";
import {
    FiActivity,
    FiAlertTriangle,
    FiCalendar,
    FiCheckCircle,
    FiClock,
    FiRefreshCw,
    FiSearch,
    FiTool,
    FiChevronLeft,
    FiChevronRight,
    FiX,
} from "react-icons/fi";

const STATUS_OPTIONS = [
    "ALL",
    "OPEN",
    "ASSIGNED",
    "IN_PROGRESS",
    "COMPLETED",
    "CANCELLED",
];

const statusLabel = (status) =>
    String(status || "UNKNOWN")
        .replaceAll("_", " ")
        .toLowerCase()
        .replace(/\b\w/g, (char) => char.toUpperCase());

export default function TechnicianTasks() {
    const [tasks, setTasks] = useState([]);
    const [workload, setWorkload] = useState([]);
    const [summary, setSummary] = useState({
        totalTasks: 0,
        overdueTasks: 0,
        countsByStatus: {},
    });

    const [statusFilter, setStatusFilter] = useState("ALL");
    const [search, setSearch] = useState("");

    const [page, setPage] = useState(0);
    const pageSize = 10;

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [selectedTask, setSelectedTask] = useState(null);

    const loadTasks = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const params = {
                page,
                size: pageSize,
            };

            if (statusFilter !== "ALL") {
                params.status = statusFilter;
            }

            const [response, workloadRes] = await Promise.all([
                api.get("/api/technician/tasks/my", { params }),
                api.get("/api/technician/workload").catch(() => ({ data: [] })),
            ]);

            const data = response.data || {};

            setTasks(Array.isArray(data.tasks) ? data.tasks : []);
            setWorkload(Array.isArray(workloadRes.data) ? workloadRes.data : []);

            setSummary({
                totalTasks: data.totalTasks ?? 0,
                overdueTasks: data.overdueTasks ?? 0,
                countsByStatus: data.countsByStatus || {},
            });
        } catch (err) {
            console.error("Technician task loading error:", err);

            setTasks([]);
            setSummary({
                totalTasks: 0,
                overdueTasks: 0,
                countsByStatus: {},
            });

            setError(
                err.response?.data?.message ||
                err.response?.data?.detail ||
                "Unable to load assigned tasks. Check your technician permissions."
            );
        } finally {
            setLoading(false);
        }
    }, [page, statusFilter]);

    useEffect(() => {
        loadTasks();
    }, [loadTasks]);

    const filteredTasks = useMemo(() => {
        const keyword = search.toLowerCase().trim();

        if (!keyword) return tasks;

        return tasks.filter((task) => {
            return (
                task.title?.toLowerCase().includes(keyword) ||
                task.workOrderNumber?.toLowerCase().includes(keyword) ||
                task.equipmentName?.toLowerCase().includes(keyword) ||
                task.assetTag?.toLowerCase().includes(keyword) ||
                task.description?.toLowerCase().includes(keyword) ||
                task.type?.toLowerCase().includes(keyword)
            );
        });
    }, [tasks, search]);

    const groupedTasks = useMemo(() => {
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const endOfToday = new Date(startOfToday.getTime() + 86400000);
        const endOfWeek = new Date(startOfToday.getTime() + 7 * 86400000);

        const groups = [
            { key: "OVERDUE", label: "Overdue", items: [] },
            { key: "TODAY", label: "Due Today", items: [] },
            { key: "WEEK", label: "This Week", items: [] },
            { key: "LATER", label: "Later / Completed", items: [] },
        ];

        filteredTasks.forEach((task) => {
            const isTerminal = ["COMPLETED", "CANCELLED"].includes(task.status);
            if (!isTerminal && task.overdue) {
                groups[0].items.push(task);
                return;
            }
            const end = task.expectedEndDate ? new Date(task.expectedEndDate) : null;
            if (!isTerminal && end && !Number.isNaN(end.getTime())) {
                if (end < now) {
                    groups[0].items.push(task);
                } else if (end >= startOfToday && end < endOfToday) {
                    groups[1].items.push(task);
                } else if (end < endOfWeek) {
                    groups[2].items.push(task);
                } else {
                    groups[3].items.push(task);
                }
            } else {
                groups[3].items.push(task);
            }
        });

        return groups.filter((g) => g.items.length > 0);
    }, [filteredTasks]);

    const completedCount =
        summary.countsByStatus?.COMPLETED || 0;

    const activeCount =
        (summary.countsByStatus?.ASSIGNED || 0) +
        (summary.countsByStatus?.IN_PROGRESS || 0);

    const openCount =
        summary.countsByStatus?.OPEN || 0;

    const formatDate = (date) => {
        if (!date) return "—";

        const parsed = new Date(date);

        if (Number.isNaN(parsed.getTime())) return "—";

        return parsed.toLocaleString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        });
    };

    const getPriorityClass = (priority) => {
        return `technician-priority ${String(
            priority || "NORMAL"
        ).toLowerCase()}`;
    };

    const getStatusClass = (status) => {
        return `technician-status ${String(
            status || "unknown"
        ).toLowerCase()}`;
    };

    const handleStatusChange = (value) => {
        setStatusFilter(value);
        setPage(0);
    };

    const handlePageChange = (direction) => {
        setPage((previous) => Math.max(0, previous + direction));
    };

    return (
        <div className="technician-tasks-page">
            <div className="calibration-page-header">
                <div>
                    <div className="calibration-eyebrow">
                        LABORATORY OPERATIONS
                    </div>

                    <h1>Technician Tasks</h1>

                    <p>
                        Review assigned work orders, track deadlines and
                        monitor your maintenance workload.
                    </p>
                </div>

                <button
                    className="calibration-refresh-btn"
                    onClick={loadTasks}
                    disabled={loading}
                >
                    <FiRefreshCw />
                    Refresh Tasks
                </button>
            </div>

            {error && (
                <div className="calibration-alert error">
                    <FiAlertTriangle />
                    <span>{error}</span>
                    <button onClick={() => setError("")}>
                        <FiX />
                    </button>
                </div>
            )}

            <div className="technician-task-stats">
                <div className="technician-task-stat">
                    <div className="technician-task-stat-icon blue">
                        <FiTool />
                    </div>
                    <div>
                        <span>Total Tasks</span>
                        <h2>{summary.totalTasks}</h2>
                    </div>
                </div>

                <div className="technician-task-stat">
                    <div className="technician-task-stat-icon orange">
                        <FiActivity />
                    </div>
                    <div>
                        <span>Active Tasks</span>
                        <h2>{activeCount}</h2>
                    </div>
                </div>

                <div className="technician-task-stat">
                    <div className="technician-task-stat-icon red">
                        <FiAlertTriangle />
                    </div>
                    <div>
                        <span>Overdue Tasks</span>
                        <h2>{summary.overdueTasks}</h2>
                    </div>
                </div>

                <div className="technician-task-stat">
                    <div className="technician-task-stat-icon green">
                        <FiCheckCircle />
                    </div>
                    <div>
                        <span>Completed</span>
                        <h2>{completedCount}</h2>
                    </div>
                </div>
            </div>

            <div className="technician-workload-card">
                <div className="technician-workload-heading">
                    <div>
                        <h2>Task Distribution</h2>
                        <p>Your work-order status breakdown</p>
                    </div>
                </div>

                <div className="technician-workload-grid">
                    <div>
                        <span className="workload-dot open"></span>
                        <span>Open</span>
                        <strong>{openCount}</strong>
                    </div>

                    <div>
                        <span className="workload-dot assigned"></span>
                        <span>Assigned</span>
                        <strong>
                            {summary.countsByStatus?.ASSIGNED || 0}
                        </strong>
                    </div>

                    <div>
                        <span className="workload-dot progress"></span>
                        <span>In Progress</span>
                        <strong>
                            {summary.countsByStatus?.IN_PROGRESS || 0}
                        </strong>
                    </div>

                    <div>
                        <span className="workload-dot completed"></span>
                        <span>Completed</span>
                        <strong>{completedCount}</strong>
                    </div>

                    <div>
                        <span className="workload-dot cancelled"></span>
                        <span>Cancelled</span>
                        <strong>
                            {summary.countsByStatus?.CANCELLED || 0}
                        </strong>
                    </div>
                </div>
            </div>

            {workload.length > 0 && (
                <div className="technician-workload-card">
                    <div className="technician-workload-heading">
                        <div>
                            <h2>Team Technician Workload</h2>
                            <p>Active, in-progress, and overdue task distribution across lab technicians</p>
                        </div>
                    </div>
                    <div className="calibration-table-wrapper">
                        <table className="calibration-table">
                            <thead>
                                <tr>
                                    <th>Technician</th>
                                    <th>Email</th>
                                    <th>Active</th>
                                    <th>In Progress</th>
                                    <th>Overdue</th>
                                    <th>Next Scheduled</th>
                                </tr>
                            </thead>
                            <tbody>
                                {workload.map((tech) => (
                                    <tr key={tech.technicianId}>
                                        <td><strong>{tech.fullName}</strong></td>
                                        <td>{tech.email}</td>
                                        <td>{tech.activeTaskCount}</td>
                                        <td>{tech.inProgressTaskCount}</td>
                                        <td>
                                            <span style={{ color: tech.overdueTaskCount > 0 ? "#dc2626" : "inherit", fontWeight: 600 }}>
                                                {tech.overdueTaskCount}
                                            </span>
                                        </td>
                                        <td>{tech.nextScheduledDate ? formatDate(tech.nextScheduledDate) : "—"}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            <div className="technician-tasks-card">
                <div className="calibration-section-header">
                    <div>
                        <h2>My Assigned Work Orders</h2>
                        <p>
                            Tasks assigned to your technician account.
                        </p>
                    </div>
                </div>

                <div className="calibration-toolbar">
                    <div className="calibration-search">
                        <FiSearch />
                        <input
                            type="text"
                            placeholder="Search work order, equipment or task..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </div>

                    <select
                        value={statusFilter}
                        onChange={(e) => handleStatusChange(e.target.value)}
                    >
                        {STATUS_OPTIONS.map((status) => (
                            <option key={status} value={status}>
                                {status === "ALL"
                                    ? "All Task Statuses"
                                    : statusLabel(status)}
                            </option>
                        ))}
                    </select>
                </div>

                {loading ? (
                    <div className="calibration-empty">
                        Loading your assigned tasks...
                    </div>
                ) : filteredTasks.length === 0 ? (
                    <div className="calibration-empty">
                        <FiCheckCircle size={34} />
                        <h3>No tasks found</h3>
                        <p>
                            There are no tasks matching your current filters.
                        </p>
                    </div>
                ) : (
                    <div className="technician-task-list">
                        {groupedTasks.map((group) => (
                            <div key={group.key} style={{ marginBottom: "1.25rem" }}>
                                <h3 style={{ fontSize: "0.95rem", fontWeight: 700, color: group.key === "OVERDUE" ? "#dc2626" : "#334155", marginBottom: "0.6rem" }}>
                                    {group.label} ({group.items.length})
                                </h3>
                                {group.items.map((task) => (
                            <div
                                className="technician-task-item"
                                key={task.id}
                            >
                                <div className="technician-task-main">
                                    <div className="technician-task-title-row">
                                        <div>
                      <span className="technician-workorder-number">
                        {task.workOrderNumber ||
                            `WO-${task.id}`}
                      </span>

                                            <h3>
                                                {task.title || "Maintenance Work Order"}
                                            </h3>
                                        </div>

                                        <span className={getStatusClass(task.status)}>
                      {statusLabel(task.status)}
                    </span>
                                    </div>

                                    <p className="technician-task-description">
                                        {task.description ||
                                            "No task description provided."}
                                    </p>

                                    <div className="technician-task-meta">
                    <span>
                      <FiTool />
                        {task.equipmentName || "Equipment not specified"}
                    </span>

                                        <span>
                      <FiActivity />
                                            {task.type || "GENERAL"}
                    </span>

                                        <span>
                      <FiCalendar />
                      Due: {formatDate(task.expectedEndDate)}
                    </span>
                                    </div>
                                </div>

                                <div className="technician-task-side">
                  <span className={getPriorityClass(task.priority)}>
                    {task.priority || "NORMAL"}
                  </span>

                                    {task.overdue && (
                                        <span className="technician-overdue-label">
                      <FiAlertTriangle />
                      Overdue
                    </span>
                                    )}

                                    <button
                                        className="technician-details-btn"
                                        onClick={() => setSelectedTask(task)}
                                    >
                                        View Details
                                    </button>
                                </div>
                            </div>
                                ))}
                            </div>
                        ))}
                    </div>
                )}

                <div className="technician-pagination">
          <span>
            Page {page + 1}
              {filteredTasks.length > 0 &&
                  ` · ${filteredTasks.length} tasks displayed`}
          </span>

                    <div>
                        <button
                            onClick={() => handlePageChange(-1)}
                            disabled={page === 0 || loading}
                        >
                            <FiChevronLeft />
                            Previous
                        </button>

                        <button
                            onClick={() => handlePageChange(1)}
                            disabled={
                                loading || tasks.length < pageSize
                            }
                        >
                            Next
                            <FiChevronRight />
                        </button>
                    </div>
                </div>
            </div>

            {selectedTask && (
                <div
                    className="calibration-modal-overlay"
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget) {
                            setSelectedTask(null);
                        }
                    }}
                >
                    <div className="calibration-modal technician-detail-modal">
                        <div className="calibration-modal-header">
                            <div>
                <span className="technician-workorder-number">
                  {selectedTask.workOrderNumber ||
                      `WO-${selectedTask.id}`}
                </span>

                                <h2>
                                    {selectedTask.title || "Work Order Details"}
                                </h2>
                            </div>

                            <button
                                onClick={() => setSelectedTask(null)}
                                aria-label="Close"
                            >
                                <FiX />
                            </button>
                        </div>

                        <div className="technician-detail-content">
                            <div className="technician-detail-badges">
                <span className={getStatusClass(selectedTask.status)}>
                  {statusLabel(selectedTask.status)}
                </span>

                                <span className={getPriorityClass(selectedTask.priority)}>
                  {selectedTask.priority || "NORMAL"} Priority
                </span>

                                {selectedTask.overdue && (
                                    <span className="technician-overdue-label">
                    Overdue
                  </span>
                                )}
                            </div>

                            <div className="technician-detail-grid">
                                <div>
                                    <label>Equipment</label>
                                    <strong>
                                        {selectedTask.equipmentName || "—"}
                                    </strong>
                                </div>

                                <div>
                                    <label>Asset Tag</label>
                                    <strong>
                                        {selectedTask.assetTag || "—"}
                                    </strong>
                                </div>

                                <div>
                                    <label>Work Order Type</label>
                                    <strong>{selectedTask.type || "—"}</strong>
                                </div>

                                <div>
                                    <label>Assigned Technician</label>
                                    <strong>
                                        {selectedTask.assignedTechnicianName || "—"}
                                    </strong>
                                </div>

                                <div>
                                    <label>Expected Start</label>
                                    <strong>
                                        {formatDate(selectedTask.expectedStartDate)}
                                    </strong>
                                </div>

                                <div>
                                    <label>Expected Completion</label>
                                    <strong>
                                        {formatDate(selectedTask.expectedEndDate)}
                                    </strong>
                                </div>

                                <div>
                                    <label>Actual Start</label>
                                    <strong>
                                        {formatDate(selectedTask.actualStartDate)}
                                    </strong>
                                </div>

                                <div>
                                    <label>Actual Completion</label>
                                    <strong>
                                        {formatDate(selectedTask.actualEndDate)}
                                    </strong>
                                </div>
                            </div>

                            <div className="technician-detail-description">
                                <label>Description</label>
                                <p>
                                    {selectedTask.description ||
                                        "No description available."}
                                </p>
                            </div>

                            <div className="technician-detail-description">
                                <label>Resolution Notes</label>
                                <p>
                                    {selectedTask.resolutionNotes ||
                                        "No resolution notes recorded yet."}
                                </p>
                            </div>

                            <div className="technician-detail-description">
                                <label>Service Logs</label>

                                {selectedTask.serviceLogs?.length > 0 ? (
                                    <div className="technician-service-logs">
                                        {selectedTask.serviceLogs.map((log, index) => (
                                            <div key={log.id || index}>
                                                <strong>
                                                    {log.action || log.description || "Service activity"}
                                                </strong>
                                                <p>
                                                    {log.notes || log.details || "No additional notes"}
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p>No service logs recorded.</p>
                                )}
                            </div>

                            {selectedTask.cost != null && (
                                <div className="technician-detail-description">
                                    <label>Recorded Cost</label>
                                    <p>₹{selectedTask.cost}</p>
                                </div>
                            )}
                        </div>

                        <div className="calibration-modal-footer">
                            <button
                                className="calibration-cancel-btn"
                                onClick={() => setSelectedTask(null)}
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
