import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import api from "../../services/api";
import DashboardHeader from "../../components/dashboard/DashboardHeader";
import DashboardKpiCard from "../../components/dashboard/DashboardKpiCard";
import DashboardSection from "../../components/dashboard/DashboardSection";
import {
  FiLayers,
  FiCalendar,
  FiShare2,
  FiFileText,
  FiBarChart2,
  FiCheckCircle,
  FiArrowRight,
  FiTrendingUp,
  FiCompass,
  FiActivity,
  FiShield,
} from "react-icons/fi";

export default function DepartmentHeadDashboard() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [departmentInsights, setDepartmentInsights] = useState(null);
  const [utilizationHeatmap, setUtilizationHeatmap] = useState([]);
  const [equipments, setEquipments] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [agreements, setAgreements] = useState([]);
  const [accessRequests, setAccessRequests] = useState([]);

  const [stats, setStats] = useState({
    totalEquipments: 0,
    activeBookingsCount: 0,
    interInstitutionRequestsCount: 0,
    activeAgreementsCount: 0,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [equipRes, bookingsRes, agreeRes, reqRes] = await Promise.allSettled([
        api.get("/api/equipment"),
        api.get("/api/bookings"),
        api.get("/api/sharing/agreements"),
        api.get("/api/sharing/access-requests/department", { params: { page: 0, size: 100 } }),
      ]);

      let equipList = [];
      if (equipRes.status === "fulfilled" && equipRes.value?.data) {
        const d = equipRes.value.data;
        equipList = Array.isArray(d) ? d : Array.isArray(d?.content) ? d.content : [];
        setEquipments(equipList);
      }

      let bookList = [];
      if (bookingsRes.status === "fulfilled" && bookingsRes.value?.data) {
        const b = bookingsRes.value.data;
        bookList = Array.isArray(b) ? b : Array.isArray(b?.content) ? b.content : [];
        setBookings(bookList);
      }

      let agreeList = [];
      if (agreeRes.status === "fulfilled" && agreeRes.value?.data) {
        const a = agreeRes.value.data;
        agreeList = Array.isArray(a) ? a : Array.isArray(a?.content) ? a.content : [];
        setAgreements(agreeList);
      }

      let reqList = [];
      if (reqRes.status === "fulfilled" && reqRes.value?.data) {
        const r = reqRes.value.data;
        reqList = Array.isArray(r) ? r : Array.isArray(r?.content) ? r.content : [];
        setAccessRequests(reqList);
      }

      const activeBookings = bookList.filter(
          (b) => b.status === "CONFIRMED" || b.status === "IN_USE"
      ).length;

      setStats({
        totalEquipments: equipList.length,
        activeBookingsCount: activeBookings,
        interInstitutionRequestsCount: reqList.filter((r) => r.status === "PENDING").length || reqList.length,
        activeAgreementsCount: agreeList.filter((a) => a.status === "ACTIVE").length || agreeList.length,
      });
    } catch (err) {
      console.error("Failed to load department head dashboard data", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      api.get("/api/dashboard/department"),
      api.get("/api/analytics/utilization/heatmap?scope=DEPARTMENT&period=LAST_7_DAYS"),
    ]).then(([dashboardResult, heatmapResult]) => {
      if (!active) return;
      if (dashboardResult.status === "fulfilled") setDepartmentInsights(dashboardResult.value.data);
      if (heatmapResult.status === "fulfilled") {
        const data = heatmapResult.value.data;
        setUtilizationHeatmap(Array.isArray(data) ? data : []);
      }
    });
    return () => { active = false; };
  }, []);

  const formatDateTime = (dateStr, timeStr) => {
    if (!dateStr) return "—";
    try {
      const date = new Date(dateStr);
      const formatted = date.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
      });
      return timeStr ? `${formatted} (${timeStr})` : formatted;
    } catch {
      return dateStr;
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case "CONFIRMED":
        return <span className="status-badge status-confirmed">Confirmed</span>;
      case "IN_USE":
        return <span className="status-badge status-in_use">In Use</span>;
      case "PENDING_APPROVAL":
      case "PENDING":
        return <span className="status-badge status-pending">Pending</span>;
      case "COMPLETED":
        return <span className="status-badge status-completed">Completed</span>;
      default:
        return <span className="status-badge status-idle">{status || "Unknown"}</span>;
    }
  };

  return (
      <div className="enterprise-dashboard">
        <DashboardHeader
            roleTitle="Department Head"
            institutionName={user?.collegeName || user?.institutionName || "Academic Department"}
            title="Department Resource &amp; Research Oversight"
            subtitle="Coordinate departmental laboratory infrastructure, request inter-institution equipment, and manage agreements."
            actions={
              <div style={{ display: "flex", gap: "8px" }}>
                <Link
                    to="/dashboard/sharing/discovery"
                    className="btn-primary"
                    style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                >
                  <FiCompass size={15} />
                  <span>Explore Partner Equipment</span>
                </Link>
                <Link
                    to="/dashboard/sharing/agreements"
                    className="btn-secondary"
                    style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                >
                  <FiFileText size={15} />
                  <span>Sharing Agreements</span>
                </Link>
              </div>
            }
        />

        {departmentInsights && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "16px", marginBottom: "var(--space-5)" }}>
              <DashboardSection title="Department Operations" subtitle="Live departmental resource and service indicators" icon={FiActivity}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "12px" }}>
                  {[
                    ["No-show rate", `${Number(departmentInsights.noShowRate || 0).toFixed(1)}%`],
                    ["Pending approvals", departmentInsights.pendingApprovals ?? 0],
                    ["Active maintenance", departmentInsights.activeMaintenanceRequests ?? 0],
                    ["Downtime", `${Number(departmentInsights.totalDowntimeHours || 0).toFixed(1)} hrs`],
                  ].map(([label, value]) => <div key={label} style={{ background: "var(--surface-subtle)", borderRadius: "10px", padding: "13px" }}><div style={{ color: "var(--text-muted)", fontSize: "12px" }}>{label}</div><strong style={{ fontSize: "21px" }}>{value}</strong></div>)}
                </div>
                <div style={{ marginTop: "14px" }}>
                  <strong style={{ fontSize: "13px" }}>Equipment utilization</strong>
                  {(departmentInsights.equipmentWiseUtilization || []).slice(0, 6).map((eq) => (
                      <div key={eq.equipmentId} style={{ marginTop: "10px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", fontSize: "12px" }}><span>{eq.equipmentName}</span><strong>{Number(eq.utilizationRate || 0).toFixed(1)}%</strong></div>
                        <div style={{ height: "7px", borderRadius: "10px", background: "var(--surface-subtle)", overflow: "hidden" }}><div style={{ width: `${Math.min(100, Math.max(0, Number(eq.utilizationRate || 0)))}%`, height: "100%", background: "var(--brand-primary)" }} /></div>
                      </div>
                  ))}
                </div>
              </DashboardSection>
              <DashboardSection title="High-demand & maintenance alerts" subtitle="Equipment requiring attention" icon={FiShield}>
                {(departmentInsights.highDemandEquipment || []).length ? departmentInsights.highDemandEquipment.slice(0, 5).map((item) => (
                    <div key={item.equipmentId} style={{ padding: "9px 0", borderBottom: "1px solid var(--border-subtle)" }}>
                      <strong>{item.equipmentName}</strong>
                      <div style={{ color: "var(--text-muted)", fontSize: "12px" }}>{item.bookingCount} bookings · {item.waitlistCount} waitlisted · {Number(item.utilizationRate || 0).toFixed(1)}% utilization</div>
                    </div>
                )) : <div className="dashboard-empty-state"><p>No high-demand equipment alerts.</p></div>}
                <div style={{ marginTop: "12px", display: "flex", justifyContent: "space-between", fontSize: "13px" }}><span>Equipment under maintenance</span><strong>{departmentInsights.equipmentUnderMaintenance ?? 0}</strong></div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px" }}><span>Upcoming maintenance</span><strong>{departmentInsights.scheduledUpcomingMaintenance ?? 0}</strong></div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px" }}><span>Unresolved issues</span><strong>{departmentInsights.unresolvedIssues ?? 0}</strong></div>
                <Link to="/dashboard/maintenance" className="dashboard-section-action-link" style={{ display: "inline-block", marginTop: "12px" }}>Open maintenance workspace</Link>
              </DashboardSection>
              <DashboardSection title="Weekly utilization heatmap" subtitle="168 hourly slots across the last seven days" icon={FiBarChart2}>
                {utilizationHeatmap.length ? (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(12, minmax(0, 1fr))", gap: "4px" }}>
                      {utilizationHeatmap.map((slot, index) => {
                        const value = Number(slot.utilizationPercent || 0);
                        return <div key={`${slot.dayOfWeek}-${slot.hour}-${index}`} title={`${slot.dayName || "Day"} ${slot.timeLabel || ""}: ${value.toFixed(0)}% utilization`} style={{ height: "18px", borderRadius: "3px", background: `rgba(37, 99, 235, ${0.12 + Math.min(100, Math.max(0, value)) / 125})` }} />;
                      })}
                    </div>
                ) : <div className="dashboard-empty-state"><p>Heatmap data is not available for this period.</p></div>}
                <div style={{ color: "var(--text-muted)", fontSize: "11px", marginTop: "8px" }}>Darker cells indicate higher utilization.</div>
              </DashboardSection>
            </div>
        )}

        {/* KPI Cards */}
        <div className="dashboard-kpi-grid">
          <DashboardKpiCard
              title="Department Instruments"
              value={stats.totalEquipments}
              subtitle="Internal departmental assets"
              icon={FiLayers}
              variant="primary"
              to="/dashboard/department-head/equipments"
              loading={loading}
          />
          <DashboardKpiCard
              title="Active Research Bookings"
              value={stats.activeBookingsCount}
              subtitle="Currently running &amp; scheduled"
              icon={FiCalendar}
              variant="teal"
              to="/dashboard/department-head/bookings"
              loading={loading}
          />
          <DashboardKpiCard
              title="Inter-Institution Requests"
              value={stats.interInstitutionRequestsCount}
              subtitle="External access requests"
              icon={FiShare2}
              variant={stats.interInstitutionRequestsCount > 0 ? "warning" : "neutral"}
              to="/dashboard/sharing/agreements"
              loading={loading}
          />
          <DashboardKpiCard
              title="Sharing Agreements"
              value={stats.activeAgreementsCount}
              subtitle="Institutional partnerships"
              icon={FiFileText}
              variant="neutral"
              to="/dashboard/sharing/agreements"
              loading={loading}
          />
        </div>

        {/* Main Grid: Inter-Institution Discovery & Recent Bookings */}
        <div className="dashboard-main-grid">
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
            {/* Inter-Institution Sharing Banner / Callout */}
            <div
                style={{
                  background: "linear-gradient(135deg, #0F172A 0%, #1E293B 100%)",
                  color: "#F8FAFC",
                  borderRadius: "var(--radius-md)",
                  padding: "24px",
                  boxShadow: "var(--shadow-card)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "16px",
                }}
            >
              <div style={{ maxWidth: "560px" }}>
              <span style={{ fontSize: "11px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "#60A5FA" }}>
                INTER-INSTITUTION RESOURCE ACCESS
              </span>
                <h3 style={{ margin: "4px 0 8px 0", fontSize: "18px", color: "#FFFFFF" }}>
                  Need Specialized Instruments Outside Your Campus?
                </h3>
                <p style={{ margin: 0, fontSize: "13px", color: "#94A3B8", lineHeight: 1.5 }}>
                  Department Heads have direct authority to browse high-end equipment (TEM, NMR, X-Ray) listed by accredited partner colleges and initiate inter-institutional access requests.
                </p>
              </div>
              <Link
                  to="/dashboard/sharing/discovery"
                  className="btn-primary"
                  style={{
                    background: "#2563EB",
                    border: "none",
                    color: "#FFFFFF",
                    whiteSpace: "nowrap",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                  }}
              >
                <FiCompass size={16} />
                <span>Request Partner Equipment</span>
              </Link>
            </div>

            {/* Department Bookings Table */}
            <DashboardSection
                title="Department Research Bookings"
                subtitle="Overview of laboratory usage across researchers"
                actionText="View All Bookings"
                actionTo="/dashboard/department-head/bookings"
                icon={FiCalendar}
                noPadding
            >
              {loading ? (
                  <div className="dashboard-empty-state">
                    <p>Loading bookings...</p>
                  </div>
              ) : bookings.length === 0 ? (
                  <div className="dashboard-empty-state">
                    <FiCalendar size={30} className="dashboard-empty-icon" />
                    <h4>No Department Bookings Recorded</h4>
                    <p>Reservations placed by department researchers will appear here.</p>
                  </div>
              ) : (
                  <div className="dashboard-table-wrap">
                    <table className="dashboard-clean-table">
                      <thead>
                      <tr>
                        <th>Researcher</th>
                        <th>Instrument</th>
                        <th>Scheduled Slot</th>
                        <th>Status</th>
                        <th style={{ textAlign: "right" }}>Action</th>
                      </tr>
                      </thead>
                      <tbody>
                      {bookings.slice(0, 5).map((booking) => (
                          <tr key={booking.id}>
                            <td>
                              <strong>{booking.userName || booking.userEmail || `User #${booking.userId}`}</strong>
                            </td>
                            <td>{booking.equipmentName || `Equipment #${booking.equipmentId}`}</td>
                            <td>{formatDateTime(booking.startDate, booking.startTime)}</td>
                            <td>{getStatusBadge(booking.status)}</td>
                            <td style={{ textAlign: "right" }}>
                              <Link
                                  to="/dashboard/department-head/bookings"
                                  className="dashboard-section-action-link"
                              >
                                Details
                              </Link>
                            </td>
                          </tr>
                      ))}
                      </tbody>
                    </table>
                  </div>
              )}
            </DashboardSection>
          </div>

          {/* Right Column: Fast Tools & Sharing Agreements */}
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
            {/* Quick Shortcuts */}
            <DashboardSection
                title="Strategic Actions"
                subtitle="Departmental governance"
                icon={FiTrendingUp}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <Link to="/dashboard/sharing/discovery" className="dashboard-action-tile">
                  <div className="action-tile-icon" style={{ background: "var(--brand-primary-subtle)", color: "var(--brand-primary)" }}>
                    <FiCompass size={18} />
                  </div>
                  <div className="action-tile-content">
                    <strong>Inter-Institution Discovery</strong>
                    <p>Request equipment from partner institutions</p>
                  </div>
                </Link>

                <Link to="/dashboard/sharing/agreements" className="dashboard-action-tile">
                  <div className="action-tile-icon" style={{ background: "var(--brand-teal-subtle)", color: "var(--brand-teal)" }}>
                    <FiFileText size={18} />
                  </div>
                  <div className="action-tile-content">
                    <strong>Sharing Contracts</strong>
                    <p>Review agreements &amp; institutional approvals</p>
                  </div>
                </Link>

                <Link to="/dashboard/department-head/equipments" className="dashboard-action-tile">
                  <div className="action-tile-icon" style={{ background: "var(--surface-subtle)", color: "var(--text-secondary)" }}>
                    <FiLayers size={18} />
                  </div>
                  <div className="action-tile-content">
                    <strong>Department Inventory</strong>
                    <p>View instrument specifications &amp; health</p>
                  </div>
                </Link>

                <Link to="/dashboard/analytics" className="dashboard-action-tile">
                  <div className="action-tile-icon" style={{ background: "var(--status-info-bg)", color: "var(--status-info-text)" }}>
                    <FiBarChart2 size={18} />
                  </div>
                  <div className="action-tile-content">
                    <strong>Utilization Reports</strong>
                    <p>Analyze research activity &amp; hours utilized</p>
                  </div>
                </Link>
              </div>
            </DashboardSection>

            {/* Active Sharing Agreements */}
            <DashboardSection
                title="Active Partnerships"
                subtitle="External collaborative agreements"
                actionText="All Agreements"
                actionTo="/dashboard/sharing/agreements"
                icon={FiShare2}
            >
              {agreements.length === 0 ? (
                  <div className="dashboard-empty-state" style={{ padding: "16px" }}>
                    <p>No active cross-institution agreements established.</p>
                  </div>
              ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    {agreements.slice(0, 3).map((ag) => (
                        <div
                            key={ag.id}
                            style={{
                              padding: "10px 12px",
                              background: "var(--surface-subtle)",
                              borderRadius: "var(--radius-sm)",
                              fontSize: "12.5px",
                            }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 600, color: "var(--text-primary)" }}>
                            <span>{ag.partnerInstitutionName || `Partner #${ag.partnerInstitutionId || ag.id}`}</span>
                            <span className="status-badge status-confirmed">Active</span>
                          </div>
                          <div style={{ color: "var(--text-muted)", fontSize: "11.5px", marginTop: "2px" }}>
                            Inter-University Shared Research Policy
                          </div>
                        </div>
                    ))}
                  </div>
              )}
            </DashboardSection>
          </div>
        </div>
      </div>
  );
}
