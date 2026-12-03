import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { useAuth } from "../../context/AuthContext";
import api from "../../services/api";
import DashboardHeader from "../../components/dashboard/DashboardHeader";
import DashboardKpiCard from "../../components/dashboard/DashboardKpiCard";
import DashboardSection from "../../components/dashboard/DashboardSection";
import {
  FiLayers,
  FiTrendingUp,
  FiDollarSign,
  FiFileText,
  FiCalendar,
  FiActivity,
  FiCheckCircle,
  FiArrowRight,
  FiShield,
  FiGlobe,
} from "react-icons/fi";

export default function InstitutionAdminDashboard() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [institutionInsights, setInstitutionInsights] = useState(null);
  const [equipments, setEquipments] = useState([]);
  const [agreements, setAgreements] = useState([]);
  const [accessRequests, setAccessRequests] = useState([]);
  const [sharingSummary, setSharingSummary] = useState({
    totalSharedHours: 0,
    totalFeesEarned: 0,
    activePartnersCount: 0,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [equipRes, agreeRes, reqRes, summaryRes] = await Promise.allSettled([
        api.get("/api/equipment"),
        api.get("/api/sharing/agreements"),
        api.get("/api/sharing/access-requests/owner-institution", { params: { page: 0, size: 100 } }),
        api.get("/api/sharing/analytics/summary"),
      ]);

      let equipList = [];
      if (equipRes.status === "fulfilled" && equipRes.value?.data) {
        const d = equipRes.value.data;
        equipList = Array.isArray(d) ? d : Array.isArray(d?.content) ? d.content : [];
        setEquipments(equipList);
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

      if (summaryRes.status === "fulfilled" && summaryRes.value?.data) {
        const s = summaryRes.value.data;
        setSharingSummary({
          totalSharedHours: Number(s.totalHoursProvided ?? s.totalSharedHours ?? 0),
          totalFeesEarned: Number(s.feesEarned ?? s.totalFeesEarned ?? 0),
          activePartnersCount: Number(s.activeAgreements ?? s.totalPartners ?? s.activePartnersCount ?? agreeList.length),
        });
      }
    } catch (err) {
      console.error("Failed to load institution admin dashboard data", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    let active = true;
    api.get("/api/dashboard/institution")
        .then((response) => { if (active) setInstitutionInsights(response.data); })
        .catch((error) => console.error("Failed to load institutional intelligence", error));
    return () => { active = false; };
  }, []);

  const pendingRequests = accessRequests.filter((r) => r.status === "PENDING");

  const formatDateTime = (dateStr) => {
    if (!dateStr) return "—";
    try {
      return new Date(dateStr).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    } catch {
      return dateStr;
    }
  };

  return (
      <div className="enterprise-dashboard">
        <DashboardHeader
            roleTitle="Institution Administrator"
            institutionName={user?.collegeName || user?.institutionName || "University Administration"}
            title="Institutional Governance &amp; Cross-Campus Sharing"
            subtitle="Manage university laboratory assets, monitor inter-institutional resource sharing contracts, and review access requests."
            actions={
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <Link
                    to="/dashboard/sharing/discovery"
                    className="btn-secondary"
                    style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                >
                  <FiGlobe size={15} />
                  <span>Shared Discovery</span>
                </Link>
                <Link
                    to="/dashboard/sharing/agreements"
                    className="btn-primary"
                    style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                >
                  <FiFileText size={15} />
                  <span>Review Sharing Contracts</span>
                </Link>
                <Link
                    to="/dashboard/reports"
                    className="btn-secondary"
                    style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                >
                  <FiTrendingUp size={15} />
                  <span>Reports &amp; Export</span>
                </Link>
              </div>
            }
        />

        {institutionInsights && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "16px", marginBottom: "var(--space-5)" }}>
              <DashboardSection title="Institution-wide utilization" subtitle={`${institutionInsights.totalDepartments ?? 0} departments · ${institutionInsights.totalEquipment ?? 0} assets`} icon={FiActivity}>
                <div style={{ fontSize: "30px", fontWeight: 750, color: "var(--brand-primary)" }}>{Number(institutionInsights.overallInstitutionUtilizationRate || 0).toFixed(1)}%</div>
                <div style={{ color: "var(--text-muted)", fontSize: "12px", marginBottom: "12px" }}>Overall institutional utilization</div>
                {(institutionInsights.crossDepartmentUtilization || []).map((dept) => (
                    <div key={dept.departmentId} style={{ marginTop: "10px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", gap: "8px" }}><span>{dept.departmentName} ({dept.equipmentCount})</span><strong>{Number(dept.utilizationRate || 0).toFixed(1)}%</strong></div>
                      <div style={{ height: "7px", background: "var(--surface-subtle)", borderRadius: "10px", overflow: "hidden" }}><div style={{ height: "100%", width: `${Math.min(100, Math.max(0, Number(dept.utilizationRate || 0)))}%`, background: "var(--brand-primary)" }} /></div>
                    </div>
                ))}
              </DashboardSection>
              <DashboardSection title="Procurement & cost intelligence" subtitle="Institutional asset and operating expenditure" icon={FiDollarSign}>
                {[
                  ["Asset value", institutionInsights.totalAssetValue],
                  ["Maintenance expenditure", institutionInsights.totalMaintenanceExpenditure],
                  ["Cost per utilization hour", institutionInsights.costPerUtilizationHour],
                ].map(([label, value]) => <div key={label} style={{ display: "flex", justifyContent: "space-between", gap: "10px", padding: "10px 0", borderBottom: "1px solid var(--border-subtle)" }}><span style={{ color: "var(--text-secondary)", fontSize: "13px" }}>{label}</span><strong>₹{Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</strong></div>)}
                <div style={{ marginTop: "12px" }}>
                  <strong style={{ fontSize: "13px" }}>Department budget utilization</strong>
                  {(institutionInsights.departmentBudgetUtilization || []).slice(0, 6).map((item) => <div key={item.departmentId} style={{ marginTop: "9px" }}><div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px" }}><span>{item.departmentName}</span><strong>{Number(item.spentPercentage || 0).toFixed(1)}%</strong></div><div style={{ height: "6px", background: "var(--surface-subtle)", borderRadius: "8px" }}><div style={{ width: `${Math.min(100, Math.max(0, Number(item.spentPercentage || 0)))}%`, height: "6px", borderRadius: "8px", background: "var(--status-success-text)" }} /></div></div>)}
                </div>
              </DashboardSection>
              <DashboardSection title="Lifecycle & ROI monitoring" subtitle="Identify assets requiring replacement, maintenance, or redistribution" icon={FiTrendingUp}>
                {(institutionInsights.equipmentLifecycleAndRoi || []).slice(0, 6).map((item) => (
                    <div key={item.equipmentId} style={{ padding: "9px 0", borderBottom: "1px solid var(--border-subtle)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}><strong>{item.equipmentName}</strong><span className={`status-badge ${item.lifecycleStatus === "OPTIMAL" ? "status-confirmed" : "status-pending"}`}>{(item.lifecycleStatus || "REVIEW").replaceAll("_", " ")}</span></div>
                      <div style={{ color: "var(--text-muted)", fontSize: "12px" }}>{item.departmentName || "Unassigned"} · {Number(item.totalUtilizationHours || 0).toFixed(1)} usage hours · ₹{Number(item.effectiveCostPerHour || 0).toFixed(2)}/hr</div>
                    </div>
                ))}
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", marginTop: "10px" }}><span>Maintenance downtime</span><strong>{Number(institutionInsights.totalMaintenanceDowntimeHours || 0).toFixed(1)} hrs</strong></div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px" }}><span>Inter-department sharing</span><strong>{institutionInsights.totalInterDepartmentSharingVolume ?? 0} bookings</strong></div>
              </DashboardSection>
              <DashboardSection title="System & user administration" subtitle="Dashboard data connection and administration shortcuts" icon={FiShield}>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "9px 0" }}><span>Institution analytics API</span><span className="status-badge status-confirmed">Connected</span></div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "9px 0" }}><span>Institution assets loaded</span><strong>{institutionInsights.totalEquipment ?? 0}</strong></div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "9px 0" }}><span>Departments monitored</span><strong>{institutionInsights.totalDepartments ?? 0}</strong></div>
                <Link to="/dashboard/institution-admin/equipments" className="dashboard-section-action-link" style={{ display: "inline-block", marginTop: "10px" }}>Manage institutional assets</Link>
                <p style={{ color: "var(--text-muted)", fontSize: "11px", marginTop: "10px" }}>Live infrastructure health and institution-scoped user administration require dedicated backend endpoints; this panel does not invent those metrics.</p>
              </DashboardSection>
            </div>
        )}

        {/* KPI Cards */}
        <div className="dashboard-kpi-grid">
          <DashboardKpiCard
              title="Campus Instruments"
              value={equipments.length}
              subtitle="Total university inventory"
              icon={FiLayers}
              variant="primary"
              to="/dashboard/institution-admin/equipments"
              loading={loading}
          />
          <DashboardKpiCard
              title="Shared Hours Provided"
              value={sharingSummary.totalSharedHours}
              unit="hrs"
              subtitle="To partner institutions"
              icon={FiTrendingUp}
              variant="teal"
              to="/dashboard/sharing/analytics"
              loading={loading}
          />
          <DashboardKpiCard
              title="Cost Recovery Earned"
              value={`₹${sharingSummary.totalFeesEarned.toLocaleString("en-IN")}`}
              subtitle="Inter-institutional usage fees"
              icon={FiDollarSign}
              variant="success"
              to="/dashboard/sharing/analytics"
              loading={loading}
          />
          <DashboardKpiCard
              title="Partner Agreements"
              value={sharingSummary.activePartnersCount || agreements.length}
              subtitle="Active sharing memorandums"
              icon={FiGlobe}
              variant="neutral"
              to="/dashboard/sharing/agreements"
              loading={loading}
          />
        </div>

        {/* Main Grid: Access Requests Queue & Partnership Performance */}
        <div className="dashboard-main-grid">
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
            {/* Access Requests Table */}
            <DashboardSection
                title="External Institution Access Requests"
                subtitle="Cross-institutional booking applications requiring institutional authorization"
                actionText="Manage Requests"
                actionTo="/dashboard/sharing/agreements"
                icon={FiFileText}
                noPadding
            >
              {loading ? (
                  <div className="dashboard-empty-state">
                    <p>Loading access requests...</p>
                  </div>
              ) : accessRequests.length === 0 ? (
                  <div className="dashboard-empty-state">
                    <FiCheckCircle size={30} className="dashboard-empty-icon" style={{ color: "var(--brand-teal)" }} />
                    <h4>No Pending Access Requests</h4>
                    <p>All external partner booking requests have been reviewed.</p>
                  </div>
              ) : (
                  <div className="dashboard-table-wrap">
                    <table className="dashboard-clean-table">
                      <thead>
                      <tr>
                        <th>Requesting Institution</th>
                        <th>Instrument</th>
                        <th>Requested Range</th>
                        <th>Status</th>
                        <th style={{ textAlign: "right" }}>Action</th>
                      </tr>
                      </thead>
                      <tbody>
                      {accessRequests.slice(0, 5).map((req) => (
                          <tr key={req.id}>
                            <td>
                              <strong>{req.requestingInstitutionName || req.requestingCollegeName || `Institution #${req.requestingInstitutionId || req.id}`}</strong>
                              <span style={{ display: "block", fontSize: "11px", color: "var(--text-muted)" }}>
                            By: {req.requestorName || req.requestorEmail || "Faculty Researcher"}
                          </span>
                            </td>
                            <td>{req.equipmentName || `Item #${req.equipmentId}`}</td>
                            <td>
                              {formatDateTime(req.requestedStartDate)} - {formatDateTime(req.requestedEndDate)}
                            </td>
                            <td>
                          <span className={`status-badge ${req.status === "APPROVED" ? "status-confirmed" : req.status === "PENDING" ? "status-pending" : "status-idle"}`}>
                            {req.status || "Pending"}
                          </span>
                            </td>
                            <td style={{ textAlign: "right" }}>
                              <Link
                                  to="/dashboard/sharing/agreements"
                                  className="dashboard-section-action-link"
                              >
                                Review
                              </Link>
                            </td>
                          </tr>
                      ))}
                      </tbody>
                    </table>
                  </div>
              )}
            </DashboardSection>

            {/* Inter-Institution Partnership Summary Box */}
            <DashboardSection
                title="Resource Sharing Revenue &amp; Optimization"
                subtitle="Financial recovery and utilization breakdown across partner universities"
                actionText="Open Full Analytics"
                actionTo="/dashboard/sharing/analytics"
                icon={FiTrendingUp}
            >
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "16px" }}>
                <div style={{ background: "var(--surface-subtle)", padding: "16px", borderRadius: "var(--radius-sm)" }}>
                  <span style={{ fontSize: "12px", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>Total Shared Volume</span>
                  <div style={{ fontSize: "24px", fontWeight: 700, color: "var(--brand-primary)", marginTop: "4px" }}>
                    {sharingSummary.totalSharedHours} hrs
                  </div>
                  <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>Across accredited partners</span>
                </div>

                <div style={{ background: "var(--surface-subtle)", padding: "16px", borderRadius: "var(--radius-sm)" }}>
                  <span style={{ fontSize: "12px", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>Fee Recovery Balance</span>
                  <div style={{ fontSize: "24px", fontWeight: 700, color: "var(--status-success-text)", marginTop: "4px" }}>
                    ₹{sharingSummary.totalFeesEarned.toLocaleString("en-IN")}
                  </div>
                  <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>Subsidies &amp; equipment revenue</span>
                </div>

                <div style={{ background: "var(--surface-subtle)", padding: "16px", borderRadius: "var(--radius-sm)" }}>
                  <span style={{ fontSize: "12px", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>Active Agreements</span>
                  <div style={{ fontSize: "24px", fontWeight: 700, color: "var(--brand-teal)", marginTop: "4px" }}>
                    {agreements.length}
                  </div>
                  <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>Bilateral MOUs in effect</span>
                </div>
              </div>
              {agreements.length > 0 && (
                <div style={{ width: "100%", height: 190, marginTop: "16px" }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={agreements.slice(0, 6).map((a) => ({
                        name: a.partnerInstitutionName || `Partner #${a.partnerInstitutionId || a.id}`,
                        rate: Number(a.hourlyRate || a.discountRatePercent || 0),
                      }))}
                      margin={{ top: 6, right: 16, left: -10, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="rate" name="Agreed Rate / Discount" fill="#0d9488" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </DashboardSection>
          </div>

          {/* Right Column: Governance Shortcuts */}
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
            {/* Institutional Governance Actions */}
            <DashboardSection
                title="Governance Actions"
                subtitle="Campus administrative controls"
                icon={FiShield}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <Link to="/dashboard/sharing/agreements" className="dashboard-action-tile">
                  <div className="action-tile-icon" style={{ background: "var(--brand-primary-subtle)", color: "var(--brand-primary)" }}>
                    <FiFileText size={18} />
                  </div>
                  <div className="action-tile-content">
                    <strong>Sharing Contracts &amp; Requests</strong>
                    <p>Authorize external access &amp; manage partner terms</p>
                  </div>
                </Link>

                <Link to="/dashboard/sharing/analytics" className="dashboard-action-tile">
                  <div className="action-tile-icon" style={{ background: "var(--brand-teal-subtle)", color: "var(--brand-teal)" }}>
                    <FiTrendingUp size={18} />
                  </div>
                  <div className="action-tile-content">
                    <strong>Sharing Analytics</strong>
                    <p>Exchange balances, trends &amp; partner reports</p>
                  </div>
                </Link>

                <Link to="/dashboard/institution-admin/equipments" className="dashboard-action-tile">
                  <div className="action-tile-icon" style={{ background: "var(--surface-subtle)", color: "var(--text-secondary)" }}>
                    <FiLayers size={18} />
                  </div>
                  <div className="action-tile-content">
                    <strong>Campus Equipments</strong>
                    <p>Monitor assets across all academic departments</p>
                  </div>
                </Link>

                <Link to="/dashboard/institution-admin/bookings" className="dashboard-action-tile">
                  <div className="action-tile-icon" style={{ background: "var(--status-info-bg)", color: "var(--status-info-text)" }}>
                    <FiCalendar size={18} />
                  </div>
                  <div className="action-tile-content">
                    <strong>All Campus Reservations</strong>
                    <p>Institutional schedule log &amp; booking audit</p>
                  </div>
                </Link>
              </div>
            </DashboardSection>
          </div>
        </div>
      </div>
  );
}
