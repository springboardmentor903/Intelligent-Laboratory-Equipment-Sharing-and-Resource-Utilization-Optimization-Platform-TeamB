import { useCallback, useEffect, useMemo, useState } from "react";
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
import api from "../../services/api";
import { previewReport, exportReportPdf, exportReportExcel } from "../../services/reportApi";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import {
  FiFileText,
  FiDownload,
  FiRefreshCw,
  FiBarChart2,
  FiClock,
  FiLayers,
  FiTool,
  FiShare2,
  FiDollarSign,
  FiFilter,
} from "react-icons/fi";

const REPORT_TYPES = [
  {
    key: "EQUIPMENT_UTILIZATION",
    label: "Equipment Utilization",
    description: "Asset usage hours, booking counts, and utilization rates.",
    icon: FiBarChart2,
  },
  {
    key: "DEPARTMENT_USAGE",
    label: "Department Usage",
    description: "Department-wise equipment hours, bookings, and no-show rates.",
    icon: FiLayers,
  },
  {
    key: "MAINTENANCE_DOWNTIME",
    label: "Maintenance & Downtime",
    description: "Work order history, repair expenditure, and downtime impact.",
    icon: FiTool,
  },
  {
    key: "EQUIPMENT_SHARING",
    label: "Equipment Sharing",
    description: "Cross-department and external institution sharing volume & fees.",
    icon: FiShare2,
  },
  {
    key: "PROCUREMENT_COST_ANALYSIS",
    label: "Procurement & Cost ROI",
    description: "Purchase cost, maintenance cost, lifecycle age, and ROI status.",
    icon: FiDollarSign,
  },
];

function defaultDateRange() {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 30);
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
}

function triggerBlobDownload(blobData, filename) {
  const url = window.URL.createObjectURL(new Blob([blobData]));
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export default function ReportsExportPage() {
  const { user } = useAuth();
  const toast = useToast();
  const isSystemAdmin = user?.role === "SYSTEM_ADMINISTRATOR";

  const defaults = useMemo(() => defaultDateRange(), []);
  const [reportType, setReportType] = useState("EQUIPMENT_UTILIZATION");
  const [startDate, setStartDate] = useState(defaults.startDate);
  const [endDate, setEndDate] = useState(defaults.endDate);
  const [departmentId, setDepartmentId] = useState("");
  const [collegeId, setCollegeId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [equipmentId, setEquipmentId] = useState("");

  // Metadata dropdowns
  const [departments, setDepartments] = useState([]);
  const [colleges, setColleges] = useState([]);
  const [categories, setCategories] = useState([]);
  const [equipments, setEquipments] = useState([]);

  // Report output
  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(""); // "pdf" | "excel" | ""
  const [page, setPage] = useState(0);
  const pageSize = 15;

  useEffect(() => {
    Promise.allSettled([
      api.get("/api/departments"),
      api.get("/api/colleges"),
      api.get("/api/equipment-categories"),
      api.get("/api/equipment"),
    ]).then(([deptRes, colRes, catRes, eqRes]) => {
      if (deptRes.status === "fulfilled" && Array.isArray(deptRes.value?.data)) {
        setDepartments(deptRes.value.data);
      }
      if (colRes.status === "fulfilled" && Array.isArray(colRes.value?.data)) {
        setColleges(colRes.value.data);
      }
      if (catRes.status === "fulfilled" && Array.isArray(catRes.value?.data)) {
        setCategories(catRes.value.data);
      }
      if (eqRes.status === "fulfilled") {
        const d = eqRes.value?.data;
        setEquipments(Array.isArray(d) ? d : Array.isArray(d?.content) ? d.content : []);
      }
    });
  }, []);

  const buildPayload = useCallback(() => {
    if (startDate && endDate && endDate < startDate) {
      toast.error("End date must be on or after start date.");
      return null;
    }
    return {
      reportType,
      startDate: startDate ? `${startDate}T00:00:00Z` : undefined,
      endDate: endDate ? `${endDate}T23:59:59Z` : undefined,
      departmentId: departmentId ? Number(departmentId) : undefined,
      collegeId: collegeId ? Number(collegeId) : undefined,
      categoryId: categoryId ? Number(categoryId) : undefined,
      equipmentId: equipmentId ? Number(equipmentId) : undefined,
    };
  }, [reportType, startDate, endDate, departmentId, collegeId, categoryId, equipmentId, toast]);

  const loadPreview = useCallback(async () => {
    const payload = buildPayload();
    if (!payload) return;

    setLoading(true);
    try {
      const res = await previewReport(payload);
      setReportData(res.data);
      setPage(0);
    } catch (err) {
      console.error("Failed to generate report preview", err);
      toast.error(err.response?.data?.message || "Unable to generate report preview.");
      setReportData(null);
    } finally {
      setLoading(false);
    }
  }, [buildPayload, toast]);

  useEffect(() => {
    loadPreview();
  }, [reportType]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleExport(format) {
    const payload = buildPayload();
    if (!payload) return;

    setExporting(format);
    try {
      const res =
        format === "pdf"
          ? await exportReportPdf({ ...payload, format: "PDF" })
          : await exportReportExcel({ ...payload, format: "EXCEL" });

      const ext = format === "pdf" ? "pdf" : "xlsx";
      const fileDate = new Date().toISOString().slice(0, 10);
      triggerBlobDownload(res.data, `${reportType.toLowerCase()}_${fileDate}.${ext}`);
      toast.success(`${format.toUpperCase()} report downloaded successfully.`);
    } catch (err) {
      console.error(`Export ${format} failed`, err);
      toast.error(`Failed to export ${format.toUpperCase()} report.`);
    } finally {
      setExporting("");
    }
  }

  function handleResetFilters() {
    setStartDate(defaults.startDate);
    setEndDate(defaults.endDate);
    setDepartmentId("");
    setCollegeId("");
    setCategoryId("");
    setEquipmentId("");
  }

  // Derive chart series from reportData.rows depending on reportType
  const chartConfig = useMemo(() => {
    const rows = reportData?.rows || [];
    if (!rows.length) return null;

    const topRows = rows.slice(0, 10);
    switch (reportType) {
      case "EQUIPMENT_UTILIZATION":
        return {
          title: "Equipment Utilization (%) & Booked Hours",
          data: topRows.map((r) => ({
            name: (r.equipmentName || `Eq #${r.equipmentId}`).slice(0, 18),
            primary: Number(r.utilizationPercent || 0),
            secondary: Number(r.bookedHours || 0),
          })),
          primaryLabel: "Utilization %",
          secondaryLabel: "Booked Hours",
        };
      case "DEPARTMENT_USAGE":
        return {
          title: "Department Utilization (%) & Total Hours",
          data: topRows.map((r) => ({
            name: (r.departmentName || `Dept #${r.departmentId}`).slice(0, 18),
            primary: Number(r.utilizationPercent || 0),
            secondary: Number(r.totalHours || 0),
          })),
          primaryLabel: "Utilization %",
          secondaryLabel: "Delivered Hours",
        };
      case "MAINTENANCE_DOWNTIME":
        return {
          title: "Work Order Downtime (Hours) & Cost",
          data: topRows.map((r) => ({
            name: (r.workOrderNumber || r.equipmentName || "WO").slice(0, 16),
            primary: Number(r.downtimeHours || 0),
            secondary: Number(r.cost || 0),
          })),
          primaryLabel: "Downtime (hrs)",
          secondaryLabel: "Repair Cost (₹)",
        };
      case "EQUIPMENT_SHARING":
        return {
          title: "Shared Equipment Sessions: Duration & Fee",
          data: topRows.map((r) => ({
            name: (r.equipmentName || `#${r.bookingId}`).slice(0, 18),
            primary: Number(r.durationHours || 0),
            secondary: Number(r.totalFee || 0),
          })),
          primaryLabel: "Duration (hrs)",
          secondaryLabel: "Total Fee (₹)",
        };
      case "PROCUREMENT_COST_ANALYSIS":
        return {
          title: "Asset Purchase Cost vs Maintenance Cost",
          data: topRows.map((r) => ({
            name: (r.equipmentName || `Eq #${r.equipmentId}`).slice(0, 18),
            primary: Number(r.purchaseCost || 0),
            secondary: Number(r.maintenanceCost || 0),
          })),
          primaryLabel: "Purchase Cost (₹)",
          secondaryLabel: "Maintenance Cost (₹)",
        };
      default:
        return null;
    }
  }, [reportData, reportType]);

  const rows = reportData?.rows || [];
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const pagedRows = rows.slice(page * pageSize, (page + 1) * pageSize);

  return (
    <div className="admin-page-container">
      {/* Header */}
      <div className="admin-header-row">
        <div>
          <p className="admin-eyebrow">INTELLIGENCE REPORTING &amp; DOCUMENT EXPORT</p>
          <h1 className="admin-title">Analytics Reports &amp; Exports</h1>
          <p className="admin-subtitle">
            Generate filtered operational, utilization, maintenance, sharing, and lifecycle ROI reports with interactive previews, PDF, and Excel export.
          </p>
        </div>

        <div className="admin-header-actions" style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={loading || exporting !== ""}
            onClick={() => handleExport("excel")}
          >
            <FiDownload size={15} />
            <span>{exporting === "excel" ? "Exporting..." : "Export Excel (.xlsx)"}</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            disabled={loading || exporting !== ""}
            onClick={() => handleExport("pdf")}
          >
            <FiFileText size={15} />
            <span>{exporting === "pdf" ? "Exporting..." : "Export PDF"}</span>
          </button>
        </div>
      </div>

      {/* Report Type Selector Cards */}
      <div className="report-type-grid">
        {REPORT_TYPES.map((rt) => {
          const Icon = rt.icon;
          const active = reportType === rt.key;
          return (
            <button
              key={rt.key}
              type="button"
              className={`report-type-card ${active ? "active" : ""}`}
              onClick={() => setReportType(rt.key)}
            >
              <div className="report-type-icon">
                <Icon size={18} />
              </div>
              <div style={{ textAlign: "left" }}>
                <strong>{rt.label}</strong>
                <p>{rt.description}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className="admin-filter-bar" style={{ gap: "12px" }}>
        <div className="admin-filter-group">
          <FiFilter size={15} color="#64748b" />
          <span className="admin-filter-label">From:</span>
          <input
            type="date"
            className="admin-input"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </div>

        <div className="admin-filter-group">
          <span className="admin-filter-label">To:</span>
          <input
            type="date"
            className="admin-input"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </div>

        {isSystemAdmin && (
          <select
            className="admin-select"
            value={collegeId}
            onChange={(e) => setCollegeId(e.target.value)}
          >
            <option value="">All Institutions</option>
            {colleges.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}

        <select
          className="admin-select"
          value={departmentId}
          onChange={(e) => setDepartmentId(e.target.value)}
        >
          <option value="">All Departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>

        <select
          className="admin-select"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          className="admin-select"
          style={{ maxWidth: "200px" }}
          value={equipmentId}
          onChange={(e) => setEquipmentId(e.target.value)}
        >
          <option value="">All Equipment</option>
          {equipments.map((eq) => (
            <option key={eq.id} value={eq.id}>
              {eq.name}
            </option>
          ))}
        </select>

        <div style={{ display: "flex", gap: "8px", marginLeft: "auto" }}>
          <button type="button" className="btn btn-secondary" onClick={handleResetFilters}>
            Reset
          </button>
          <button type="button" className="btn btn-primary" onClick={loadPreview} disabled={loading}>
            <FiRefreshCw size={14} />
            <span>Apply &amp; Preview</span>
          </button>
        </div>
      </div>

      {/* Report Content */}
      {loading ? (
        <div className="admin-loading-state">
          <FiClock className="spin-icon" style={{ marginRight: "8px" }} />
          Generating live analytics report...
        </div>
      ) : !reportData ? (
        <div className="admin-empty-card">
          <FiFileText size={40} style={{ color: "#9ca3af", marginBottom: "12px" }} />
          <h3>Unable to load report</h3>
          <p>Verify your filter parameters and click Apply &amp; Preview to retry.</p>
        </div>
      ) : (
        <>
          {/* Summary Metadata & KPIs */}
          <div className="report-meta-banner">
            <div>
              <strong style={{ color: "#0f172a", fontSize: "1.05rem" }}>{reportData.reportTitle}</strong>
              <div style={{ fontSize: "0.82rem", color: "#64748b", marginTop: "2px" }}>
                {reportData.institutionName} · Period: {reportData.filterPeriodSummary}
              </div>
            </div>
            <div style={{ fontSize: "0.8rem", color: "#64748b", textAlign: "right" }}>
              <div>Generated by: {reportData.generatedBy || user?.fullName || "Staff"}</div>
              <div>{rows.length} record{rows.length === 1 ? "" : "s"}</div>
            </div>
          </div>

          <div className="utilization-kpi-grid" style={{ marginBottom: "4px" }}>
            {(reportData.summaryKpis || []).map((kpi) => (
              <div key={kpi.label} className="utilization-kpi-card">
                <span style={{ fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", color: "#64748b", letterSpacing: "0.04em" }}>
                  {kpi.label}
                </span>
                <div
                  style={{
                    fontSize: "1.65rem",
                    fontWeight: 800,
                    marginTop: "6px",
                    color:
                      kpi.status === "POSITIVE"
                        ? "#15803d"
                        : kpi.status === "WARNING"
                          ? "#b45309"
                          : "#0f172a",
                  }}
                >
                  {kpi.value}
                </div>
                <span style={{ fontSize: "0.8rem", color: "#64748b" }}>{kpi.subtitle}</span>
              </div>
            ))}
          </div>

          {/* Chart Preview */}
          {chartConfig && chartConfig.data.length > 0 && (
            <div className="report-chart-card">
              <h3 style={{ margin: "0 0 14px", fontSize: "1rem", fontWeight: 700, color: "#0f172a" }}>
                {chartConfig.title} (Top {chartConfig.data.length})
              </h3>
              <div style={{ width: "100%", height: "280px" }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartConfig.data} margin={{ top: 8, right: 20, left: 0, bottom: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#475569" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#475569" }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="primary" name={chartConfig.primaryLabel} fill="#2563eb" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="secondary" name={chartConfig.secondaryLabel} fill="#0d9488" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Detailed Table */}
          {rows.length === 0 ? (
            <div className="admin-empty-card">
              <FiBarChart2 size={36} style={{ color: "#9ca3af", marginBottom: "10px" }} />
              <h3>No matching records</h3>
              <p>No data matched the selected date range and filters for this report.</p>
            </div>
          ) : (
            <>
              <div className="admin-table-wrapper">
                <table className="admin-table">
                  <thead>
                    <tr>
                      {(reportData.tableHeaders || []).map((header) => (
                        <th key={header}>{header}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pagedRows.map((row, idx) => (
                      <tr key={idx}>
                        {Object.values(row).map((val, colIdx) => (
                          <td key={colIdx}>{val !== null && val !== undefined ? String(val) : "—"}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "12px" }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={page <= 0}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    Previous
                  </button>
                  <span style={{ fontSize: "0.88rem", color: "#475569", fontWeight: 600 }}>
                    Page {page + 1} of {totalPages}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={page + 1 >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
