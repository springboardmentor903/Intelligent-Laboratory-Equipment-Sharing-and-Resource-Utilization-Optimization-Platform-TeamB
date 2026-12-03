import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { useSearch } from "../../context/SearchContext";
import {
  FiFileText,
  FiCheckCircle,
  FiClock,
  FiDollarSign,
  FiLayers,
  FiX,
  FiCheck,
  FiUser,
  FiSend,
  FiCompass,
  FiShield,
  FiRefreshCw,
} from "react-icons/fi";

const STATUS_PILLS = {
  PENDING: { bg: "#fef3c7", text: "#b45309", label: "Pending Home Review" },
  FORWARDED: { bg: "#e0f2fe", text: "#0369a1", label: "Pending Host Approval" },
  APPROVED: { bg: "#dcfce7", text: "#15803d", label: "Approved" },
  REJECTED: { bg: "#fee2e2", text: "#b91c1c", label: "Rejected" },
  WITHDRAWN: { bg: "#f1f5f9", text: "#475569", label: "Withdrawn" },
  PENDING_REQUESTING_APPROVAL: { bg: "#fef3c7", text: "#b45309", label: "Pending Home Approval" },
  FORWARDED_TO_OWNER: { bg: "#e0f2fe", text: "#0369a1", label: "Pending Host Approval" },
  REJECTED_BY_REQUESTING: { bg: "#fee2e2", text: "#b91c1c", label: "Rejected by Home" },
  REJECTED_BY_OWNER: { bg: "#fee2e2", text: "#b91c1c", label: "Rejected by Host" },
  ACTIVE: { bg: "#dcfce7", text: "#15803d", label: "Active" },
  REVOKED: { bg: "#fee2e2", text: "#b91c1c", label: "Revoked" },
  EXPIRED: { bg: "#fef3c7", text: "#b45309", label: "Expired" },
  COMPLETED: { bg: "#f1f5f9", text: "#64748b", label: "Completed" },
  TERMINATED: { bg: "#fee2e2", text: "#b91c1c", label: "Terminated" },
};

export default function SharingAgreementsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const { searchTerm, setSearchPlaceholder } = useSearch();

  const isStaffOrAdmin = [
    "INSTITUTION_ADMINISTRATOR",
    "DEPARTMENT_HEAD",
    "LAB_MANAGER",
    "SYSTEM_ADMINISTRATOR",
  ].includes(user?.role);

  const isInstitutionAdmin =
    user?.role === "INSTITUTION_ADMINISTRATOR" || user?.role === "SYSTEM_ADMINISTRATOR";
  const isDepartmentHead = user?.role === "DEPARTMENT_HEAD";

  const [activeTab, setActiveTab] = useState(isStaffOrAdmin ? "requests" : "my-requests");
  const [accessRequests, setAccessRequests] = useState([]);
  const [agreements, setAgreements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Review Remarks Modal: { request, action: 'approve' | 'reject-owner' | 'forward' | 'reject-requesting' }
  const [reviewModal, setReviewModal] = useState(null);
  const [remarks, setRemarks] = useState("");
  const [processingAction, setProcessingAction] = useState(false);

  // Withdraw Modal
  const [withdrawTarget, setWithdrawTarget] = useState(null);

  // Revoke Modal (Agreement or Grant)
  const [revokeTarget, setRevokeTarget] = useState(null); // { id, type: 'AGREEMENT' | 'GRANT', title }
  const [revokeReason, setRevokeReason] = useState("");

  // Usage Fees Modal
  const [usageFeeAgreement, setUsageFeeAgreement] = useState(null);
  const [feeData, setFeeData] = useState(null);
  const [loadingFees, setLoadingFees] = useState(false);

  // Grants Modal
  const [grantsAgreement, setGrantsAgreement] = useState(null);
  const [grants, setGrants] = useState([]);
  const [loadingGrants, setLoadingGrants] = useState(false);

  useEffect(() => {
    setSearchPlaceholder("Search agreements, institutions, or request purpose...");
  }, [setSearchPlaceholder]);

  // Load Access Requests
  const loadAccessRequests = useCallback(async () => {
    setLoading(true);
    try {
      if (isInstitutionAdmin) {
        const [ownerRes, reqRes] = await Promise.allSettled([
          api.get("/api/sharing/access-requests/owner-institution", { params: { page: 0, size: 100 } }),
          api.get("/api/sharing/access-requests/requesting-institution", { params: { page: 0, size: 100 } }),
        ]);
        const ownerData =
          ownerRes.status === "fulfilled" ? ownerRes.value.data?.content || ownerRes.value.data || [] : [];
        const reqData =
          reqRes.status === "fulfilled" ? reqRes.value.data?.content || reqRes.value.data || [] : [];

        const map = new Map();
        ownerData.forEach((item) => map.set(item.id, { ...item, direction: "INCOMING" }));
        reqData.forEach((item) => {
          if (!map.has(item.id)) map.set(item.id, { ...item, direction: "OUTGOING" });
        });
        setAccessRequests(Array.from(map.values()));
        return;
      }

      let endpoint = "/api/sharing/access-requests/my";
      if (isDepartmentHead) {
        endpoint = "/api/sharing/access-requests/department";
      } else if (user?.role === "LAB_MANAGER") {
        endpoint = "/api/sharing/access-requests/owner-institution";
      }

      const res = await api.get(endpoint, { params: { page: 0, size: 100 } });
      const data = res.data?.content || res.data || [];
      setAccessRequests(Array.isArray(data) ? data : []);
    } catch (err) {
      console.warn("Could not load access requests endpoint", err);
      try {
        const myRes = await api.get("/api/sharing/access-requests/my", { params: { page: 0, size: 100 } });
        setAccessRequests(myRes.data?.content || myRes.data || []);
      } catch {
        setAccessRequests([]);
      }
    } finally {
      setLoading(false);
    }
  }, [isInstitutionAdmin, isDepartmentHead, user?.role]);

  // Load Agreements
  const loadAgreements = useCallback(async () => {
    try {
      const res = await api.get("/api/sharing/agreements", { params: { page: 0, size: 100 } });
      const data = res.data?.content || res.data || [];
      setAgreements(Array.isArray(data) ? data : []);
    } catch (err) {
      console.warn("Could not load agreements", err);
      setAgreements([]);
    }
  }, []);

  useEffect(() => {
    loadAccessRequests();
    if (isStaffOrAdmin) {
      loadAgreements();
    }
  }, [loadAccessRequests, loadAgreements, isStaffOrAdmin]);

  // Approve / Reject / Forward Action
  async function handleExecuteReview() {
    if (!reviewModal) return;
    const { request, action } = reviewModal;

    if ((action === "reject-owner" || action === "reject-requesting") && !remarks.trim()) {
      toast.error("Please provide remarks explaining the rejection.");
      return;
    }

    setProcessingAction(true);
    try {
      if (action === "approve") {
        await api.post(`/api/sharing/access-requests/${request.id}/approve`, {
          remarks: remarks || "Approved for cross-institution sharing.",
        });
        toast.success(`Access request #${request.id} approved successfully.`);
      } else if (action === "reject-owner") {
        await api.post(`/api/sharing/access-requests/${request.id}/reject-owner`, {
          remarks: remarks.trim(),
        });
        toast.success(`Access request #${request.id} rejected.`);
      } else if (action === "reject-requesting") {
        await api.post(`/api/sharing/access-requests/${request.id}/reject-requesting`, {
          remarks: remarks.trim(),
        });
        toast.success(`Access request #${request.id} declined by home institution.`);
      } else if (action === "forward") {
        await api.post(`/api/sharing/access-requests/${request.id}/forward`, {
          remarks: remarks || "Forwarded to host institution administrator for review.",
        });
        toast.success(`Access request #${request.id} forwarded to host institution.`);
      }

      setReviewModal(null);
      setRemarks("");
      await loadAccessRequests();
      if (isStaffOrAdmin) await loadAgreements();
    } catch (err) {
      toast.error(err.response?.data?.detail || err.response?.data?.message || `Failed to ${action} request.`);
    } finally {
      setProcessingAction(false);
    }
  }

  // Withdraw request by applicant
  async function handleConfirmWithdraw() {
    if (!withdrawTarget) return;
    setProcessingAction(true);
    try {
      await api.post(`/api/sharing/access-requests/${withdrawTarget.id}/withdraw`);
      toast.success(`Request #${withdrawTarget.id} withdrawn successfully.`);
      setWithdrawTarget(null);
      await loadAccessRequests();
    } catch (err) {
      toast.error(err.response?.data?.detail || err.response?.data?.message || "Failed to withdraw request.");
    } finally {
      setProcessingAction(false);
    }
  }

  // Load Usage Fees
  async function handleViewFees(agreement) {
    setUsageFeeAgreement(agreement);
    setLoadingFees(true);
    try {
      const res = await api.get(`/api/sharing/agreements/${agreement.id}/usage-fees`);
      const data = res.data || {};
      const rate = data.hourlyRate ?? data.feePerHour ?? agreement.feePerHour ?? agreement.agreedHourlyRate ?? 250.0;
      let hours = data.totalUsageHours;
      if (hours === undefined || hours === null) {
        if (data.totalUsedMinutes && data.totalUsedMinutes > 0) {
          hours = Math.round((data.totalUsedMinutes / 60.0) * 10) / 10;
        } else if (data.totalBookedMinutes && data.totalBookedMinutes > 0) {
          hours = Math.round((data.totalBookedMinutes / 60.0) * 10) / 10;
        } else if (agreement.allowedStartTime && agreement.allowedEndTime) {
          const [sh, sm] = agreement.allowedStartTime.split(":").map(Number);
          const [eh, em] = agreement.allowedEndTime.split(":").map(Number);
          hours = Math.max(0, Math.round(((eh * 60 + em - sh * 60 - sm) / 60.0) * 10) / 10);
        } else {
          hours = agreement.totalUsageHours ?? 0;
        }
      }
      const gross = data.grossFees ?? hours * rate;
      const net = data.netPayable ?? gross * 0.9;
      setFeeData({
        ...data,
        totalUsageHours: hours,
        hourlyRate: rate,
        grossFees: gross,
        partnerDiscount: 10,
        netPayable: net,
      });
    } catch (err) {
      console.warn("Could not calculate fee breakdown directly", err);
      const rate = agreement.feePerHour ?? agreement.agreedHourlyRate ?? 250.0;
      let hours = agreement.totalUsageHours ?? 0;
      if (!hours && agreement.allowedStartTime && agreement.allowedEndTime) {
        const [sh, sm] = agreement.allowedStartTime.split(":").map(Number);
        const [eh, em] = agreement.allowedEndTime.split(":").map(Number);
        hours = Math.max(0, Math.round(((eh * 60 + em - sh * 60 - sm) / 60.0) * 10) / 10);
      }
      setFeeData({
        agreementId: agreement.id,
        totalUsageHours: hours,
        hourlyRate: rate,
        grossFees: hours * rate,
        partnerDiscount: 10,
        netPayable: hours * rate * 0.9,
      });
    } finally {
      setLoadingFees(false);
    }
  }

  // Load Grants
  async function handleViewGrants(agreement) {
    setGrantsAgreement(agreement);
    setLoadingGrants(true);
    try {
      const res = await api.get(`/api/sharing/agreements/${agreement.id}/grants`);
      setGrants(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.warn("Could not load grants", err);
      setGrants([]);
    } finally {
      setLoadingGrants(false);
    }
  }

  // Revoke Agreement or Grant
  async function handleExecuteRevoke() {
    if (!revokeTarget || !revokeReason.trim()) {
      toast.error("Please provide a reason for revocation.");
      return;
    }
    setProcessingAction(true);
    try {
      if (revokeTarget.type === "AGREEMENT") {
        await api.post(`/api/sharing/agreements/${revokeTarget.id}/revoke`, { reason: revokeReason.trim() });
        toast.success(`Agreement #${revokeTarget.id} has been revoked.`);
        await loadAgreements();
      } else {
        await api.post(`/api/sharing/grants/${revokeTarget.id}/revoke`, { reason: revokeReason.trim() });
        toast.success("Access grant revoked successfully.");
        if (grantsAgreement) {
          await handleViewGrants(grantsAgreement);
        }
      }
      setRevokeTarget(null);
      setRevokeReason("");
    } catch (err) {
      toast.error(err.response?.data?.detail || err.response?.data?.message || "Failed to revoke access.");
    } finally {
      setProcessingAction(false);
    }
  }

  const filteredRequests = useMemo(() => {
    return accessRequests.filter((r) => {
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        const matchPurpose = r.purpose?.toLowerCase().includes(q);
        const matchEquip = r.equipmentName?.toLowerCase().includes(q);
        const matchUser =
          r.requesterName?.toLowerCase().includes(q) ||
          r.userName?.toLowerCase().includes(q) ||
          r.userEmail?.toLowerCase().includes(q);
        const matchInst =
          r.ownerInstitutionName?.toLowerCase().includes(q) ||
          r.requestingInstitutionName?.toLowerCase().includes(q);
        if (!matchPurpose && !matchEquip && !matchUser && !matchInst) return false;
      }
      return true;
    });
  }, [accessRequests, statusFilter, searchTerm]);

  const filteredAgreements = useMemo(() => {
    return agreements.filter((a) => {
      const effectiveStatus = a.expired ? "EXPIRED" : a.status;
      if (statusFilter !== "ALL" && effectiveStatus !== statusFilter) return false;
      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        const matchHost = (a.ownerInstitutionName || a.hostInstitutionName)?.toLowerCase().includes(q);
        const matchReq = (a.partnerInstitutionName || a.requestingInstitutionName)?.toLowerCase().includes(q);
        const matchEquip = a.equipmentName?.toLowerCase().includes(q);
        if (!matchHost && !matchReq && !matchEquip) return false;
      }
      return true;
    });
  }, [agreements, statusFilter, searchTerm]);

  const pendingReqCount = accessRequests.filter((r) =>
    ["PENDING", "FORWARDED", "PENDING_REQUESTING_APPROVAL", "FORWARDED_TO_OWNER"].includes(r.status)
  ).length;
  const activeAgrCount = agreements.filter((a) => a.status === "ACTIVE" && !a.expired).length;

  function canRevokeAgreement(agr) {
    if (agr.status !== "ACTIVE" || agr.expired) return false;
    if (user?.role === "SYSTEM_ADMINISTRATOR") return true;
    if (user?.role === "INSTITUTION_ADMINISTRATOR") {
      const userInst = user?.institutionId || user?.collegeId;
      return !userInst || !agr.ownerInstitutionId || String(userInst) === String(agr.ownerInstitutionId);
    }
    return false;
  }

  return (
    <div className="admin-page-container">
      {/* Header */}
      <div className="admin-header-row">
        <div>
          <p className="admin-eyebrow">GOVERNANCE &amp; COLLABORATION CONTRACTS</p>
          <h1 className="admin-title">Sharing Agreements &amp; Access Requests</h1>
          <p className="admin-subtitle">
            Oversee inter-institution resource sharing contracts, approval workflows, researcher access grants, and usage-fee settlements.
          </p>
        </div>

        <div className="admin-header-actions" style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          {(isDepartmentHead || isInstitutionAdmin) && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate("/dashboard/sharing/discovery")}
            >
              <FiCompass size={15} />
              <span>Discover Partner Equipment</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              loadAccessRequests();
              if (isStaffOrAdmin) loadAgreements();
            }}
          >
            <FiRefreshCw size={15} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="utilization-kpi-grid" style={{ marginBottom: "4px" }}>
        <div className="utilization-kpi-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", color: "#64748b", letterSpacing: "0.04em" }}>
              Total Access Requests
            </span>
            <FiFileText size={18} color="#2563eb" />
          </div>
          <div style={{ fontSize: "1.75rem", fontWeight: 800, color: "#0f172a", marginTop: "6px" }}>
            {accessRequests.length}
          </div>
          <span style={{ fontSize: "0.8rem", color: "#64748b" }}>Incoming &amp; outgoing requests</span>
        </div>

        <div className="utilization-kpi-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", color: "#64748b", letterSpacing: "0.04em" }}>
              Pending Review
            </span>
            <FiClock size={18} color="#d97706" />
          </div>
          <div style={{ fontSize: "1.75rem", fontWeight: 800, color: "#0f172a", marginTop: "6px" }}>
            {pendingReqCount}
          </div>
          <span style={{ fontSize: "0.8rem", color: "#64748b" }}>Awaiting forward or approval</span>
        </div>

        <div className="utilization-kpi-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", color: "#64748b", letterSpacing: "0.04em" }}>
              Active Agreements
            </span>
            <FiCheckCircle size={18} color="#16a34a" />
          </div>
          <div style={{ fontSize: "1.75rem", fontWeight: 800, color: "#0f172a", marginTop: "6px" }}>
            {activeAgrCount}
          </div>
          <span style={{ fontSize: "0.8rem", color: "#64748b" }}>Currently valid sharing contracts</span>
        </div>

        <div className="utilization-kpi-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", color: "#64748b", letterSpacing: "0.04em" }}>
              Total Contracts
            </span>
            <FiShield size={18} color="#4f46e5" />
          </div>
          <div style={{ fontSize: "1.75rem", fontWeight: 800, color: "#0f172a", marginTop: "6px" }}>
            {agreements.length}
          </div>
          <span style={{ fontSize: "0.8rem", color: "#64748b" }}>All recorded institutional agreements</span>
        </div>
      </div>

      {/* Tabs + Status Filter */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
        <div className="staff-tabs-container" style={{ margin: 0, flex: 1 }}>
          {isStaffOrAdmin ? (
            <>
              <button
                type="button"
                className={`staff-tab-btn ${activeTab === "requests" ? "active" : ""}`}
                onClick={() => {
                  setActiveTab("requests");
                  setStatusFilter("ALL");
                }}
              >
                <FiFileText />
                Access Requests Workflow
                <span className="staff-tab-badge">{accessRequests.length}</span>
              </button>

              <button
                type="button"
                className={`staff-tab-btn ${activeTab === "agreements" ? "active" : ""}`}
                onClick={() => {
                  setActiveTab("agreements");
                  setStatusFilter("ALL");
                }}
              >
                <FiLayers />
                Active Sharing Agreements
                <span className="staff-tab-badge">{agreements.length}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              className={`staff-tab-btn ${activeTab === "my-requests" ? "active" : ""}`}
              onClick={() => setActiveTab("my-requests")}
            >
              <FiFileText />
              My Inter-Institution Requests
              <span className="staff-tab-badge">{accessRequests.length}</span>
            </button>
          )}
        </div>

        <div className="admin-filter-group">
          <span className="admin-filter-label">Status:</span>
          <select
            className="admin-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">All Statuses</option>
            {activeTab === "agreements" ? (
              <>
                <option value="ACTIVE">Active</option>
                <option value="EXPIRED">Expired</option>
                <option value="REVOKED">Revoked</option>
              </>
            ) : (
              <>
                <option value="PENDING">Pending Home Review</option>
                <option value="FORWARDED">Forwarded to Host</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
                <option value="WITHDRAWN">Withdrawn</option>
              </>
            )}
          </select>
        </div>
      </div>

      {/* Tab 1: Access Requests */}
      {(activeTab === "requests" || activeTab === "my-requests") && (
        <div>
          {loading ? (
            <div className="admin-loading-state">
              <FiClock className="spin-icon" style={{ marginRight: "8px" }} />
              Loading access requests...
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="admin-empty-card">
              <FiFileText size={40} style={{ color: "#9ca3af", marginBottom: "12px" }} />
              <h3>No access requests found</h3>
              <p>There are no active cross-institution access requests matching your view.</p>
            </div>
          ) : (
            <div className="admin-table-wrapper">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Req #</th>
                    <th>Equipment &amp; Host</th>
                    <th>Requester</th>
                    <th>Requested Dates</th>
                    <th>Time Slot / Cost</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRequests.map((req) => {
                    const pill = STATUS_PILLS[req.status] || {
                      bg: "#f1f5f9",
                      text: "#334155",
                      label: req.status,
                    };
                    const isPendingHome =
                      req.status === "PENDING" || req.status === "PENDING_REQUESTING_APPROVAL";
                    const isForwardedToHost =
                      req.status === "FORWARDED" || req.status === "FORWARDED_TO_OWNER";
                    const isOpen = isPendingHome || isForwardedToHost;

                    return (
                      <tr key={req.id}>
                        <td>
                          <strong>#{req.id}</strong>
                          {req.direction && (
                            <span
                              style={{
                                display: "block",
                                fontSize: "0.68rem",
                                fontWeight: 700,
                                textTransform: "uppercase",
                                color: req.direction === "INCOMING" ? "#15803d" : "#0284c7",
                                marginTop: "2px",
                              }}
                            >
                              {req.direction}
                            </span>
                          )}
                        </td>
                        <td>
                          <div className="admin-table-item-name">
                            {req.equipmentName || "Scientific Instrument"}
                          </div>
                          <div className="admin-table-sub">
                            Host: {req.ownerInstitutionName || req.institutionName || "Partner"}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontSize: "0.88rem", fontWeight: 600, color: "#0f172a" }}>
                            {req.requesterName || req.userName || req.userEmail || "Researcher"}
                          </div>
                          <div className="admin-table-sub">
                            {req.requestingInstitutionName || "Home Institution"}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontSize: "0.84rem", lineHeight: 1.45 }}>
                            <div>Start: {req.startDate || req.requestedStartDate || "—"}</div>
                            <div>End: {req.endDate || req.requestedEndDate || "—"}</div>
                          </div>
                        </td>
                        <td>
                          {req.allowedStartTime && req.allowedEndTime ? (
                            <div style={{ fontSize: "0.84rem", lineHeight: 1.35 }}>
                              <strong style={{ color: "#1e293b", display: "block" }}>
                                {req.allowedStartTime} – {req.allowedEndTime}
                              </strong>
                              <span style={{ color: "#64748b", fontSize: "0.78rem" }}>
                                {req.estimatedUsageHours ? `${req.estimatedUsageHours} hrs` : ""}
                              </span>
                              {(req.estimatedCost || req.estimatedUsageHours) && (
                                <strong style={{ color: "#15803d", display: "block", fontSize: "0.82rem", marginTop: "2px" }}>
                                  ₹{(Number(req.estimatedCost) || (req.estimatedUsageHours || 0) * (req.hourlyRate || 250)).toLocaleString("en-IN")}
                                </strong>
                              )}
                            </div>
                          ) : (
                            <div>
                              <strong>{req.estimatedUsageHours ? `${req.estimatedUsageHours} hrs` : "—"}</strong>
                              {req.estimatedUsageHours && (
                                <strong style={{ color: "#15803d", display: "block", fontSize: "0.82rem", marginTop: "2px" }}>
                                  ₹{((req.estimatedUsageHours || 0) * (req.hourlyRate || 250)).toLocaleString("en-IN")}
                                </strong>
                              )}
                            </div>
                          )}
                        </td>
                        <td>
                          <span
                            className="admin-status-pill"
                            style={{ backgroundColor: pill.bg, color: pill.text }}
                          >
                            {pill.label}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                            {/* Outgoing request pending home-institution admin review -> Forward / Reject */}
                            {isInstitutionAdmin && req.direction === "OUTGOING" && isPendingHome && (
                              <>
                                <button
                                  type="button"
                                  className="btn-action-small"
                                  style={{ background: "#2563eb", color: "#fff" }}
                                  onClick={() => setReviewModal({ request: req, action: "forward" })}
                                  title="Forward request to host institution"
                                >
                                  <FiSend size={13} /> Forward
                                </button>
                                <button
                                  type="button"
                                  className="btn-action-small"
                                  style={{ background: "#dc2626", color: "#fff" }}
                                  onClick={() => setReviewModal({ request: req, action: "reject-requesting" })}
                                  title="Decline outgoing request"
                                >
                                  <FiX size={13} /> Decline
                                </button>
                              </>
                            )}

                            {/* Incoming request for host institution admin -> Approve / Reject */}
                            {isInstitutionAdmin && req.direction !== "OUTGOING" && isOpen && (
                              <>
                                <button
                                  type="button"
                                  className="btn-action-small"
                                  style={{ background: "#16a34a", color: "#fff" }}
                                  onClick={() => setReviewModal({ request: req, action: "approve" })}
                                  title="Approve access request"
                                >
                                  <FiCheck size={13} /> Approve
                                </button>

                                <button
                                  type="button"
                                  className="btn-action-small"
                                  style={{ background: "#dc2626", color: "#fff" }}
                                  onClick={() => setReviewModal({ request: req, action: "reject-owner" })}
                                  title="Reject request"
                                >
                                  <FiX size={13} /> Reject
                                </button>
                              </>
                            )}

                            {/* Requester / Department Head can withdraw their open request */}
                            {(req.direction === "OUTGOING" || !isInstitutionAdmin) && isOpen && (
                              <button
                                type="button"
                                className="btn-action-small"
                                style={{ background: "#f1f5f9", color: "#b91c1c", border: "1px solid #fecaca" }}
                                onClick={() => setWithdrawTarget(req)}
                                title="Withdraw request"
                              >
                                Withdraw
                              </button>
                            )}

                            {!isOpen && <span style={{ fontSize: "0.78rem", color: "#94a3b8" }}>Completed</span>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Active Sharing Agreements */}
      {activeTab === "agreements" && (
        <div>
          {filteredAgreements.length === 0 ? (
            <div className="admin-empty-card">
              <FiLayers size={40} style={{ color: "#9ca3af", marginBottom: "12px" }} />
              <h3>No sharing agreements established</h3>
              <p>Agreements are automatically forged upon approval of cross-institution access requests.</p>
            </div>
          ) : (
            <div className="admin-table-wrapper">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Agr #</th>
                    <th>Partner Institutions &amp; Asset</th>
                    <th>Validity Period</th>
                    <th>Agreed Rate</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAgreements.map((agr) => {
                    const effectiveStatus = agr.expired ? "EXPIRED" : agr.status;
                    const pill = STATUS_PILLS[effectiveStatus] || {
                      bg: "#dcfce7",
                      text: "#15803d",
                      label: effectiveStatus,
                    };

                    return (
                      <tr key={agr.id}>
                        <td>
                          <strong>AGR-{agr.id}</strong>
                        </td>
                        <td>
                          <div className="admin-table-item-name">
                            {agr.ownerInstitutionName || agr.hostInstitutionName || "Host Institution"} ⇄{" "}
                            {agr.partnerInstitutionName || agr.requestingInstitutionName || "Partner Institution"}
                          </div>
                          {agr.equipmentName && (
                            <div style={{ fontSize: "0.82rem", color: "#2563eb", fontWeight: 600, marginTop: "2px" }}>
                              Instrument: {agr.equipmentName}
                            </div>
                          )}
                          <div className="admin-table-sub">
                            Scope: Inter-laboratory shared capacity
                          </div>
                        </td>
                        <td>
                          <div style={{ fontSize: "0.85rem", fontWeight: 500 }}>
                            {agr.startDate || "Ongoing"} to {agr.endDate || "Indefinite"}
                          </div>
                          {agr.allowedStartTime && agr.allowedEndTime && (
                            <div className="admin-table-sub">
                              Window: {agr.allowedStartTime} – {agr.allowedEndTime}
                            </div>
                          )}
                        </td>
                        <td>
                          <strong style={{ display: "block", color: "#0f172a" }}>
                            ₹{agr.feePerHour ?? agr.agreedHourlyRate ?? 250}/hr
                          </strong>
                          {(() => {
                            let hours = agr.totalUsageHours;
                            if ((hours === undefined || hours === null) && agr.allowedStartTime && agr.allowedEndTime) {
                              const [sh, sm] = agr.allowedStartTime.split(":").map(Number);
                              const [eh, em] = agr.allowedEndTime.split(":").map(Number);
                              hours = Math.max(0, Math.round(((eh * 60 + em - sh * 60 - sm) / 60.0) * 10) / 10);
                            }
                            if (hours && hours > 0) {
                              const rate = agr.feePerHour ?? agr.agreedHourlyRate ?? 250;
                              return (
                                <strong style={{ color: "#15803d", fontSize: "0.8rem", display: "block", marginTop: "2px" }}>
                                  Est. Total: ₹{(hours * rate).toLocaleString("en-IN")} ({hours}h)
                                </strong>
                              );
                            }
                            return null;
                          })()}
                        </td>
                        <td>
                          <span
                            className="admin-status-pill"
                            style={{ backgroundColor: pill.bg, color: pill.text }}
                          >
                            {pill.label}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className="btn-action-small"
                              style={{ background: "#059669", color: "#fff" }}
                              onClick={() => handleViewFees(agr)}
                              title="Calculate usage fees and settlements"
                            >
                              <FiDollarSign size={13} /> Usage Fees
                            </button>

                            <button
                              type="button"
                              className="btn-action-small"
                              style={{ background: "#2563eb", color: "#fff" }}
                              onClick={() => handleViewGrants(agr)}
                              title="View authorized researchers"
                            >
                              <FiUser size={13} /> Grants
                            </button>

                            {canRevokeAgreement(agr) && (
                              <button
                                type="button"
                                className="btn-action-small"
                                style={{ background: "#dc2626", color: "#fff" }}
                                onClick={() =>
                                  setRevokeTarget({
                                    id: agr.id,
                                    type: "AGREEMENT",
                                    title: `Agreement AGR-${agr.id}`,
                                  })
                                }
                                title="Revoke agreement"
                              >
                                Revoke
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Review Remarks Modal */}
      {reviewModal && (
        <div className="modal-backdrop" onClick={() => setReviewModal(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "500px" }}>
            <div className="modal-header">
              <h2 className="modal-title">
                {reviewModal.action === "approve"
                  ? "Approve Access Request"
                  : reviewModal.action === "forward"
                    ? "Forward to Host Institution"
                    : "Reject Access Request"}
              </h2>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setReviewModal(null)}
              >
                <FiX size={18} />
              </button>
            </div>

            <div className="modal-body">
              <p style={{ fontSize: "0.9rem", color: "#475569", marginBottom: "12px" }}>
                Request #{reviewModal.request.id} for{" "}
                <strong>{reviewModal.request.equipmentName || "Equipment"}</strong> by{" "}
                {reviewModal.request.requesterName || reviewModal.request.userName || reviewModal.request.userEmail}.
              </p>

              <div className="form-group">
                <label className="form-label">Review Remarks / Conditions</label>
                <textarea
                  className="form-control"
                  rows="3"
                  placeholder="Enter institutional notes, approved billing parameters, or conditions..."
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                />
              </div>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setReviewModal(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={processingAction}
                style={
                  reviewModal.action.startsWith("reject")
                    ? { background: "#dc2626", boxShadow: "none" }
                    : undefined
                }
                onClick={handleExecuteReview}
              >
                {processingAction
                  ? "Processing..."
                  : reviewModal.action === "approve"
                    ? "Approve Request"
                    : reviewModal.action === "forward"
                      ? "Forward Request"
                      : "Confirm Rejection"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Withdraw Confirmation Modal */}
      {withdrawTarget && (
        <div className="modal-backdrop" onClick={() => setWithdrawTarget(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "460px" }}>
            <div className="modal-header">
              <h2 className="modal-title">Withdraw Access Request</h2>
              <button type="button" className="modal-close-btn" onClick={() => setWithdrawTarget(null)}>
                <FiX size={18} />
              </button>
            </div>
            <div className="modal-body">
              <p style={{ margin: 0, color: "#334155" }}>
                Are you sure you want to withdraw request <strong>#{withdrawTarget.id}</strong> for{" "}
                <strong>{withdrawTarget.equipmentName || "this instrument"}</strong>?
              </p>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setWithdrawTarget(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={processingAction}
                onClick={handleConfirmWithdraw}
              >
                {processingAction ? "Withdrawing..." : "Confirm Withdraw"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Revoke Confirmation Modal */}
      {revokeTarget && (
        <div className="modal-backdrop" onClick={() => setRevokeTarget(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "500px" }}>
            <div className="modal-header">
              <h2 className="modal-title">Revoke {revokeTarget.title}</h2>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => {
                  setRevokeTarget(null);
                  setRevokeReason("");
                }}
              >
                <FiX size={18} />
              </button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: "0.9rem", color: "#475569", marginBottom: "12px" }}>
                Provide a reason for revoking access. Future external bookings under this credential will be blocked.
              </p>
              <div className="form-group">
                <label className="form-label">Revocation Reason *</label>
                <textarea
                  className="form-control"
                  rows="3"
                  placeholder="Enter reason for revocation..."
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setRevokeTarget(null);
                  setRevokeReason("");
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={processingAction || !revokeReason.trim()}
                onClick={handleExecuteRevoke}
              >
                {processingAction ? "Revoking..." : "Confirm Revoke"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Usage Fees Settlement Modal */}
      {usageFeeAgreement && (
        <div className="modal-backdrop" onClick={() => setUsageFeeAgreement(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "580px" }}>
            <div className="modal-header">
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <FiDollarSign size={20} color="#059669" />
                <h2 className="modal-title">Usage-Fee &amp; Cost-Sharing Breakdown</h2>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setUsageFeeAgreement(null)}
              >
                <FiX size={18} />
              </button>
            </div>

            <div className="modal-body">
              {loadingFees ? (
                <div style={{ padding: "20px", textAlign: "center" }}>
                  <FiClock className="spin-icon" style={{ marginRight: "8px" }} />
                  Computing usage settlements...
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                  <div style={{ padding: "12px", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                    <div style={{ fontWeight: 600, color: "#1e293b" }}>
                      Agreement AGR-{usageFeeAgreement.id}
                    </div>
                    <div style={{ fontSize: "0.85rem", color: "#64748b" }}>
                      {usageFeeAgreement.ownerInstitutionName || usageFeeAgreement.hostInstitutionName || "Host Institution"} ⇄{" "}
                      {usageFeeAgreement.partnerInstitutionName || usageFeeAgreement.requestingInstitutionName || "Partner Institution"}
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                    <div style={{ padding: "12px", background: "#f0fdf4", borderRadius: "8px", border: "1px solid #bbf7d0" }}>
                      <span style={{ fontSize: "0.82rem", color: "#166534" }}>Total Shared Hours</span>
                      <h3 style={{ margin: "4px 0 0", color: "#14532d", fontSize: "1.4rem" }}>
                        {Number(feeData?.totalUsageHours ?? 0).toFixed(1)} hrs
                      </h3>
                    </div>

                    <div style={{ padding: "12px", background: "#eff6ff", borderRadius: "8px", border: "1px solid #bfdbfe" }}>
                      <span style={{ fontSize: "0.82rem", color: "#1e40af" }}>Agreed Base Rate</span>
                      <h3 style={{ margin: "4px 0 0", color: "#1e3a8a", fontSize: "1.4rem" }}>
                        ₹{feeData?.hourlyRate || 250}/hr
                      </h3>
                    </div>
                  </div>

                  <div style={{ background: "#f8fafc", borderRadius: "8px", padding: "12px", border: "1px solid #e2e8f0" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", fontSize: "0.9rem" }}>
                      <span>Gross Billable Utilization:</span>
                      <strong>₹{Number(feeData?.grossFees || 0).toLocaleString("en-IN")}</strong>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", fontSize: "0.9rem", color: "#047857" }}>
                      <span>Inter-Institution Subsidy / Discount:</span>
                      <strong>- {feeData?.partnerDiscount || 10}%</strong>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 0 4px", borderTop: "1px solid #e2e8f0", fontSize: "1.05rem", fontWeight: 700 }}>
                      <span>Net Settlement Balance:</span>
                      <span style={{ color: "#2563eb" }}>₹{Number(feeData?.netPayable || 0).toLocaleString("en-IN")}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setUsageFeeAgreement(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Grants Modal */}
      {grantsAgreement && (
        <div className="modal-backdrop" onClick={() => setGrantsAgreement(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "560px" }}>
            <div className="modal-header">
              <h2 className="modal-title">Authorized Access Grants — AGR-{grantsAgreement.id}</h2>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setGrantsAgreement(null)}
              >
                <FiX size={18} />
              </button>
            </div>

            <div className="modal-body">
              {loadingGrants ? (
                <div style={{ padding: "20px", textAlign: "center" }}>
                  <FiClock className="spin-icon" style={{ marginRight: "8px" }} />
                  Loading active grants...
                </div>
              ) : grants.length === 0 ? (
                <p style={{ color: "#64748b", margin: 0 }}>No researchers granted active credentials yet.</p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {grants.map((g) => (
                    <div
                      key={g.id}
                      style={{
                        padding: "10px 14px",
                        border: "1px solid #e2e8f0",
                        borderRadius: "8px",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "12px",
                      }}
                    >
                      <div>
                        <strong>{g.userName || g.userEmail}</strong>
                        {g.userEmail && <div style={{ fontSize: "0.78rem", color: "#64748b" }}>{g.userEmail}</div>}
                        <div style={{ fontSize: "0.8rem", color: "#64748b" }}>
                          Valid until: {g.validUntil || grantsAgreement.endDate || "Contract Term"}
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <span
                          className="admin-status-pill"
                          style={{
                            backgroundColor: g.status === "REVOKED" ? "#fee2e2" : "#dcfce7",
                            color: g.status === "REVOKED" ? "#b91c1c" : "#15803d",
                          }}
                        >
                          {g.status || "ACTIVE"}
                        </span>
                        {g.status === "ACTIVE" && canRevokeAgreement(grantsAgreement) && (
                          <button
                            type="button"
                            className="btn-action-small"
                            style={{ background: "#dc2626", color: "#fff" }}
                            onClick={() =>
                              setRevokeTarget({
                                id: g.id,
                                type: "GRANT",
                                title: `Access Grant for ${g.userName || g.userEmail}`,
                              })
                            }
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setGrantsAgreement(null)}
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
