import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { useSearch } from "../../context/SearchContext";
import FilterDropdown from "../../components/FilterDropdown";
import EquipmentCard from "../../components/EquipmentCard";
import {
  FiShare2,
  FiCalendar,
  FiClock,
  FiSend,
  FiX,
  FiGlobe,
  FiLayers,
  FiCheckCircle,
} from "react-icons/fi";

export default function CrossInstitutionDiscoveryPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const { searchTerm, setSearchPlaceholder } = useSearch();

  const [listings, setListings] = useState([]);
  const [colleges, setColleges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedCollegeId, setSelectedCollegeId] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");

  // Request Access Modal
  const [requestModalListing, setRequestModalListing] = useState(null);
  const [requestForm, setRequestForm] = useState({
    purpose: "",
    requestedStartDate: "",
    requestedEndDate: "",
    allowedStartTime: "09:00",
    allowedEndTime: "14:00",
    notes: "",
  });
  const [submittingRequest, setSubmittingRequest] = useState(false);

  // Shared Schedule Modal
  const [scheduleModalListing, setScheduleModalListing] = useState(null);
  const [sharedSchedule, setSharedSchedule] = useState(null);
  const [loadingSchedule, setLoadingSchedule] = useState(false);

  useEffect(() => {
    setSearchPlaceholder("Search shared equipment across partner institutions...");
  }, [setSearchPlaceholder]);

  // Load Colleges
  const loadColleges = useCallback(async () => {
    try {
      const res = await api.get("/api/colleges");
      setColleges(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error("Could not load partner institutions", err);
    }
  }, []);

  // Load Listings from /api/sharing/discovery
  const loadListings = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page: 0, size: 100 };
      if (selectedCollegeId) params.institutionId = selectedCollegeId;
      if (searchTerm) params.keyword = searchTerm;

      const res = await api.get("/api/sharing/discovery", { params });
      const data = res.data?.content || res.data || [];
      setListings(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Discovery error:", err);
      toast.error("Could not load cross-institution equipment listings.");
      setListings([]);
    } finally {
      setLoading(false);
    }
  }, [selectedCollegeId, searchTerm, toast]);

  useEffect(() => {
    loadColleges();
    loadListings();
  }, [loadColleges, loadListings]);

  // Exclude own college's equipment to ensure only partner institution instruments appear
  const userCollegeId = user?.collegeId || user?.institutionId;
  const partnerListings = useMemo(() => {
    return listings.filter((item) => {
      const itemInstId = item.ownerInstitutionId || item.institutionId || item.collegeId;
      if (userCollegeId && itemInstId && String(itemInstId) === String(userCollegeId)) {
        return false;
      }
      if (selectedCategory) {
        const cat = item.categoryName || item.category || "";
        if (cat !== selectedCategory) return false;
      }
      return true;
    });
  }, [listings, userCollegeId, selectedCategory]);

  // Unique categories from partner instruments
  const categories = useMemo(
    () => Array.from(new Set(listings.map((l) => l.categoryName || l.category).filter(Boolean))),
    [listings]
  );

  // Partner colleges (excluding own college)
  const partnerColleges = useMemo(
    () => colleges.filter((c) => !(userCollegeId && String(c.id) === String(userCollegeId))),
    [colleges, userCollegeId]
  );

  // Submit Access Request
  async function handleCreateAccessRequest(e) {
    e.preventDefault();
    if (!requestModalListing) return;

    if (!requestForm.purpose.trim()) {
      toast.error("Please enter research or project purpose.");
      return;
    }
    if (!requestForm.requestedStartDate || !requestForm.requestedEndDate) {
      toast.error("Please specify both start and end dates.");
      return;
    }

    const [sh, sm] = (requestForm.allowedStartTime || "09:00").split(":").map(Number);
    const [eh, em] = (requestForm.allowedEndTime || "14:00").split(":").map(Number);
    const mins = eh * 60 + em - (sh * 60 + sm);
    const computedHours = mins > 0 ? Math.round((mins / 60) * 10) / 10 : 0;

    if (computedHours <= 0) {
      toast.error("Time To must be later than Time From.");
      return;
    }

    const endDate = requestForm.requestedEndDate;
    const [endH, endM] = (requestForm.allowedEndTime || "14:00").split(":").map(Number);
    const slotEnd = new Date(`${endDate}T${String(endH).padStart(2, "0")}:${String(endM).padStart(2, "0")}:00`);
    if (slotEnd <= new Date()) {
      toast.error("The selected time slot has already passed. Please choose a future date/time.");
      return;
    }

    setSubmittingRequest(true);
    try {
      await api.post("/api/sharing/access-requests", {
        listingId: requestModalListing.listingId || requestModalListing.id,
        equipmentId: requestModalListing.equipmentId || requestModalListing.id,
        purpose: requestForm.purpose.trim(),
        startDate: requestForm.requestedStartDate,
        endDate: requestForm.requestedEndDate,
        requestedStartDate: requestForm.requestedStartDate,
        requestedEndDate: requestForm.requestedEndDate,
        allowedStartTime: requestForm.allowedStartTime,
        allowedEndTime: requestForm.allowedEndTime,
        estimatedUsageHours: computedHours,
        notes: requestForm.notes,
      });

      toast.success(
        `Inter-institution access request for "${requestModalListing.equipmentName || requestModalListing.name}" submitted!`
      );
      setRequestModalListing(null);
      setRequestForm({
        purpose: "",
        requestedStartDate: "",
        requestedEndDate: "",
        allowedStartTime: "09:00",
        allowedEndTime: "14:00",
        notes: "",
      });
      setTimeout(() => {
        navigate("/dashboard/sharing/agreements");
      }, 900);
    } catch (err) {
      toast.error(
        err.response?.data?.detail || err.response?.data?.message || "Failed to submit inter-institution access request."
      );
    } finally {
      setSubmittingRequest(false);
    }
  }

  // Open Shared Schedule Modal
  async function handleOpenSchedule(listing) {
    setScheduleModalListing(listing);
    setLoadingSchedule(true);
    try {
      const eqId = listing.equipmentId || listing.id;
      const res = await api.get(`/api/sharing/equipment/${eqId}/shared-schedule`);
      setSharedSchedule(res.data);
    } catch (err) {
      console.warn("Could not fetch shared schedule directly", err);
      setSharedSchedule(null);
    } finally {
      setLoadingSchedule(false);
    }
  }

  return (
    <div className="admin-page-container">
      {/* Header */}
      <div className="admin-header-row">
        <div>
          <p className="admin-eyebrow">INTER-INSTITUTION COLLABORATION &amp; EXCHANGE</p>
          <h1 className="admin-title">Shared Equipment Discovery</h1>
          <p className="admin-subtitle">
            Explore laboratory instruments, specialized research cores, and compute facilities available across partnered universities and institutions.
          </p>
        </div>

        <div className="admin-header-actions" style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
          <FilterDropdown
            colleges={partnerColleges}
            selectedCollegeId={selectedCollegeId}
            onCollegeChange={setSelectedCollegeId}
            categories={categories}
            selectedCategory={selectedCategory}
            onCategoryChange={setSelectedCategory}
            showCollege={true}
            showCategory={true}
          />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate("/dashboard/sharing/agreements")}
          >
            View Sharing Agreements
          </button>
        </div>
      </div>

      {/* Summary KPI Row */}
      <div className="utilization-kpi-grid" style={{ marginBottom: "4px" }}>
        <div className="utilization-kpi-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", color: "#64748b", letterSpacing: "0.04em" }}>
              Partner Instruments
            </span>
            <FiShare2 size={18} color="#2563eb" />
          </div>
          <div style={{ fontSize: "1.75rem", fontWeight: 800, color: "#0f172a", marginTop: "6px" }}>
            {partnerListings.length}
          </div>
          <span style={{ fontSize: "0.8rem", color: "#64748b" }}>Available across partner campuses</span>
        </div>

        <div className="utilization-kpi-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", color: "#64748b", letterSpacing: "0.04em" }}>
              Partner Institutions
            </span>
            <FiGlobe size={18} color="#0d9488" />
          </div>
          <div style={{ fontSize: "1.75rem", fontWeight: 800, color: "#0f172a", marginTop: "6px" }}>
            {partnerColleges.length}
          </div>
          <span style={{ fontSize: "0.8rem", color: "#64748b" }}>Participating universities</span>
        </div>

        <div className="utilization-kpi-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", color: "#64748b", letterSpacing: "0.04em" }}>
              Equipment Categories
            </span>
            <FiLayers size={18} color="#4f46e5" />
          </div>
          <div style={{ fontSize: "1.75rem", fontWeight: 800, color: "#0f172a", marginTop: "6px" }}>
            {categories.length}
          </div>
          <span style={{ fontSize: "0.8rem", color: "#64748b" }}>Specialized laboratory domains</span>
        </div>

        <div className="utilization-kpi-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", color: "#64748b", letterSpacing: "0.04em" }}>
              Active Approvals
            </span>
            <FiCheckCircle size={18} color="#16a34a" />
          </div>
          <div style={{ fontSize: "1.75rem", fontWeight: 800, color: "#0f172a", marginTop: "6px" }}>
            {partnerListings.filter((l) => l.userStatus?.hasActiveAgreement).length}
          </div>
          <span style={{ fontSize: "0.8rem", color: "#64748b" }}>Approved sharing agreements</span>
        </div>
      </div>

      {/* Grid of Shared Instruments (White Theme EquipmentCard) */}
      {loading ? (
        <div className="admin-loading-state">
          <FiClock className="spin-icon" style={{ marginRight: "8px" }} />
          Discovering partner institution resources...
        </div>
      ) : partnerListings.length === 0 ? (
        <div className="admin-empty-card">
          <FiShare2 size={40} style={{ color: "#9ca3af", marginBottom: "12px" }} />
          <h3>No partner equipment found</h3>
          <p>
            No equipment from other colleges matches your filter parameters. Equipments from your own college are excluded so you can discover partner resources.
          </p>
          {(selectedCollegeId || selectedCategory) && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ marginTop: "12px" }}
              onClick={() => {
                setSelectedCollegeId("");
                setSelectedCategory("");
              }}
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : (
        <div className="eq-card-list">
          {partnerListings.map((item, idx) => (
            <EquipmentCard
              key={item.listingId || item.id}
              equipment={item}
              mode="discovery"
              index={idx}
              onRequestAccess={(listing) => setRequestModalListing(listing)}
              onViewSchedule={(listing) => {
                if (listing.equipmentId || listing.id) {
                  navigate(`/dashboard/equipment/${listing.equipmentId || listing.id}/schedule`);
                } else {
                  handleOpenSchedule(listing);
                }
              }}
            />
          ))}
        </div>
      )}

      {/* Request Access Modal */}
      {requestModalListing && (
        <div className="modal-backdrop" onClick={() => setRequestModalListing(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "560px" }}>
            <div className="modal-header">
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <FiSend size={20} color="#2563eb" />
                <h2 className="modal-title">Request Inter-Institution Access</h2>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setRequestModalListing(null)}
              >
                <FiX size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateAccessRequest}>
              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                <div style={{ padding: "12px", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                  <strong style={{ display: "block", color: "#1e293b", fontSize: "1rem" }}>
                    {requestModalListing.equipmentName || requestModalListing.name}
                  </strong>
                  <span style={{ fontSize: "0.85rem", color: "#64748b" }}>
                    Host Institution: {requestModalListing.ownerInstitutionName || requestModalListing.institutionName || requestModalListing.collegeName || "Partner Institution"}
                  </span>
                  <div style={{ marginTop: "6px", fontSize: "0.85rem", color: "#047857", fontWeight: 600 }}>
                    Usage Fee: ₹{requestModalListing.feePerHour ?? requestModalListing.hourlyFee ?? 250}/hr
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Research / Project Purpose *</label>
                  <textarea
                    className="form-control"
                    rows="3"
                    required
                    placeholder="Describe your research objective, experiment requirements, and why this instrument is needed..."
                    value={requestForm.purpose}
                    onChange={(e) => setRequestForm({ ...requestForm, purpose: e.target.value })}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div className="form-group">
                    <label className="form-label">Requested Start Date *</label>
                    <input
                      type="date"
                      className="form-control"
                      required
                      value={requestForm.requestedStartDate}
                      min={new Date().toISOString().split("T")[0]}
                      onChange={(e) => setRequestForm({ ...requestForm, requestedStartDate: e.target.value })}
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Requested End Date *</label>
                    <input
                      type="date"
                      className="form-control"
                      required
                      value={requestForm.requestedEndDate}
                      min={requestForm.requestedStartDate || new Date().toISOString().split("T")[0]}
                      onChange={(e) => setRequestForm({ ...requestForm, requestedEndDate: e.target.value })}
                    />
                  </div>
                </div>

                {(() => {
                  const [sh, sm] = (requestForm.allowedStartTime || "09:00").split(":").map(Number);
                  const [eh, em] = (requestForm.allowedEndTime || "14:00").split(":").map(Number);
                  const mins = eh * 60 + em - (sh * 60 + sm);
                  const hours = mins > 0 ? Math.round((mins / 60) * 10) / 10 : 0;
                  const rate = requestModalListing.hourlyFee || requestModalListing.feePerHour || requestModalListing.hourlyCost || 250;
                  const estCost = hours * rate;
                  const endDateStr = requestForm.requestedEndDate;
                  const slotIsPast = endDateStr
                    ? new Date(`${endDateStr}T${String(eh).padStart(2, "0")}:${String(em).padStart(2, "0")}:00`) <= new Date()
                    : false;

                  return (
                    <>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label">Time From *</label>
                          <input
                            type="time"
                            className="form-control"
                            required
                            value={requestForm.allowedStartTime}
                            onChange={(e) => setRequestForm({ ...requestForm, allowedStartTime: e.target.value })}
                          />
                        </div>

                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label">Time To *</label>
                          <input
                            type="time"
                            className="form-control"
                            required
                            value={requestForm.allowedEndTime}
                            onChange={(e) => setRequestForm({ ...requestForm, allowedEndTime: e.target.value })}
                          />
                        </div>
                      </div>

                      <div
                        style={{
                          padding: "10px 14px",
                          background: slotIsPast ? "#fef2f2" : "#f0fdf4",
                          borderRadius: "8px",
                          border: `1px solid ${slotIsPast ? "#fecaca" : "#bbf7d0"}`,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                          <span style={{ color: slotIsPast ? "#991b1b" : "#166534", fontSize: "0.88rem" }}>
                            Time Slot: <strong>{requestForm.allowedStartTime || "--:--"} to {requestForm.allowedEndTime || "--:--"}</strong> ({hours} hrs)
                          </span>
                          <strong style={{ color: slotIsPast ? "#dc2626" : "#15803d", fontSize: "0.95rem" }}>
                            Estimated cost: ₹{estCost.toLocaleString()}
                          </strong>
                        </div>
                        {hours <= 0 && requestForm.allowedStartTime && requestForm.allowedEndTime && (
                          <small style={{ color: "#dc2626", display: "block", marginTop: "4px" }}>
                            End time must be later than start time.
                          </small>
                        )}
                        {slotIsPast && hours > 0 && (
                          <small style={{ color: "#dc2626", display: "block", marginTop: "4px", fontWeight: 600 }}>
                            This time slot has already passed. Please select a future date or time.
                          </small>
                        )}
                      </div>
                    </>
                  );
                })()}

                <div className="form-group">
                  <label className="form-label">Additional Coordination Notes (Optional)</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. Sample preparation details, safety certification available"
                    value={requestForm.notes}
                    onChange={(e) => setRequestForm({ ...requestForm, notes: e.target.value })}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setRequestModalListing(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submittingRequest}
                >
                  {submittingRequest ? "Submitting..." : "Submit Access Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Shared Schedule Modal */}
      {scheduleModalListing && (
        <div className="modal-backdrop" onClick={() => setScheduleModalListing(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "620px" }}>
            <div className="modal-header">
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <FiCalendar size={20} color="#2563eb" />
                <h2 className="modal-title">Shared Scheduling Coordination</h2>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setScheduleModalListing(null)}
              >
                <FiX size={18} />
              </button>
            </div>

            <div className="modal-body">
              {loadingSchedule ? (
                <div style={{ padding: "24px", textAlign: "center", color: "#64748b" }}>
                  <FiClock className="spin-icon" style={{ marginRight: "8px" }} />
                  Loading shared schedule...
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                  <div style={{ padding: "12px", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                    <strong>{scheduleModalListing.equipmentName || scheduleModalListing.name}</strong>
                    <div style={{ fontSize: "0.85rem", color: "#64748b" }}>
                      Host: {scheduleModalListing.ownerInstitutionName || scheduleModalListing.institutionName || scheduleModalListing.collegeName}
                    </div>
                  </div>

                  <div>
                    <h4 style={{ fontSize: "0.95rem", fontWeight: 600, color: "#1e293b", marginBottom: "8px" }}>
                      Active Reservations &amp; Blocked Windows
                    </h4>
                    {sharedSchedule?.scheduledBlocks && sharedSchedule.scheduledBlocks.length > 0 ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        {sharedSchedule.scheduledBlocks.map((b, idx) => (
                          <div
                            key={idx}
                            style={{
                              padding: "8px 12px",
                              background: "#fef2f2",
                              border: "1px solid #fecaca",
                              borderRadius: "6px",
                              fontSize: "0.85rem",
                              color: "#991b1b",
                              display: "flex",
                              justifyContent: "space-between",
                            }}
                          >
                            <span>Reserved by: {b.reservedBy || "Partner Institution"}</span>
                            <span>
                              {new Date(b.startTime).toLocaleDateString()} (
                              {new Date(b.startTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} -{" "}
                              {new Date(b.endTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p style={{ color: "#64748b", fontSize: "0.88rem", margin: 0 }}>
                        No current schedule blocks found.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setScheduleModalListing(null)}
              >
                Close
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const target = scheduleModalListing;
                  setScheduleModalListing(null);
                  setRequestModalListing(target);
                }}
              >
                Proceed to Request Access
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
