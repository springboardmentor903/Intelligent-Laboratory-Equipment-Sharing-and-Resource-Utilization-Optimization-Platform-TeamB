
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
    getWorkOrderById,
    startWorkOrder,
    previewStartWorkOrder,
    extendWorkOrder,
    cancelWorkOrder,
    completeWorkOrder,
    addServiceLog,
    getEligibleTechnicians,
    assignTechnician,
    uploadEquipmentDocument,
    getEquipmentDocuments,
    getDocumentViewLink,
} from "../../services/maintenanceApi";

export default function WorkOrderDetails() {
    const { id } = useParams();
    const navigate = useNavigate();

    const [order, setOrder] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);
    const [notes, setNotes] = useState("");
    const [resolution, setResolution] = useState("");
    const [cost, setCost] = useState("");
    const [calResult, setCalResult] = useState("PASS");
    const [calDate, setCalDate] = useState(() => new Date().toISOString().slice(0, 10));
    const [nextCalDate, setNextCalDate] = useState("");
    const [performedBy, setPerformedBy] = useState("");
    const [calNotes, setCalNotes] = useState("");

    const [startPreview, setStartPreview] = useState(null);
    const [extendOpen, setExtendOpen] = useState(false);
    const [newEndDate, setNewEndDate] = useState("");
    const [extendReason, setExtendReason] = useState("");

    const [documents, setDocuments] = useState([]);
    const [docTitle, setDocTitle] = useState("");
    const [docFile, setDocFile] = useState(null);
    const [uploadingDoc, setUploadingDoc] = useState(false);

    const [technicians, setTechnicians] = useState([]);
    const [selectedTechnician, setSelectedTechnician] = useState("");
    const [assignmentNotes, setAssignmentNotes] = useState("");
    const [technicianError, setTechnicianError] = useState("");



    const loadOrder = async () => {
        try {
            setLoading(true);
            setError("");
            const data = await getWorkOrderById(id);
            setOrder(data);
            setResolution(data.resolutionNotes || "");
            setCost(data.cost != null ? String(data.cost) : "");
            if (data.equipmentId) {
                try {
                    const docs = await getEquipmentDocuments(data.equipmentId);
                    setDocuments(Array.isArray(docs) ? docs : []);
                } catch {
                    setDocuments([]);
                }
            }
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "Unable to load work order."
            );
        } finally {
            setLoading(false);
        }
    };

    const loadTechnicians = async () => {
        try {
            setTechnicianError("");

            const data = await getEligibleTechnicians(id);
            setTechnicians(data);

            if (order?.assignedTechnicianId) {
                setSelectedTechnician(String(order.assignedTechnicianId));
            }
        } catch (err) {
            setTechnicianError(
                err.response?.data?.message ||
                "Unable to load eligible technicians."
            );
        }
    };

    useEffect(() => {
        loadOrder();
        loadTechnicians();
    }, [id]);

    const handleStart = async () => {
        try {
            setSaving(true);
            const preview = await previewStartWorkOrder(id);
            setStartPreview(preview);
        } catch {
            // Fallback to direct confirm if preview endpoint fails
            if (!window.confirm("Start this maintenance work?")) {
                setSaving(false);
                return;
            }
            await confirmStartWork();
        } finally {
            setSaving(false);
        }
    };

    const confirmStartWork = async () => {
        try {
            setSaving(true);
            await startWorkOrder(id);
            setStartPreview(null);
            await loadOrder();
            alert("Maintenance started successfully.");
        } catch (err) {
            alert(err.response?.data?.message || "Unable to start work.");
        } finally {
            setSaving(false);
        }
    };

    const handleExtend = async (e) => {
        e.preventDefault();
        if (!newEndDate) return;
        try {
            setSaving(true);
            await extendWorkOrder(id, {
                newExpectedEndDate: new Date(newEndDate).toISOString(),
                reason: extendReason || "Extended maintenance window",
            });
            setExtendOpen(false);
            setNewEndDate("");
            setExtendReason("");
            await loadOrder();
            alert("Maintenance end date extended.");
        } catch (err) {
            alert(err.response?.data?.message || "Unable to extend work order.");
        } finally {
            setSaving(false);
        }
    };

    const handleCancel = async () => {
        const reason = window.prompt("Enter cancellation reason (optional):", "Maintenance cancelled");
        if (reason === null) return;
        try {
            setSaving(true);
            await cancelWorkOrder(id, { reason });
            await loadOrder();
            alert("Work order cancelled.");
        } catch (err) {
            alert(err.response?.data?.message || "Unable to cancel work order.");
        } finally {
            setSaving(false);
        }
    };

    const handleUploadDocument = async (e) => {
        e.preventDefault();
        if (!docFile || !order?.equipmentId) return;
        try {
            setUploadingDoc(true);
            await uploadEquipmentDocument(order.equipmentId, docTitle || docFile.name, docFile);
            setDocTitle("");
            setDocFile(null);
            const docs = await getEquipmentDocuments(order.equipmentId);
            setDocuments(Array.isArray(docs) ? docs : []);
            alert("Document uploaded.");
        } catch (err) {
            alert(err.response?.data?.message || "Unable to upload document.");
        } finally {
            setUploadingDoc(false);
        }
    };

    const handleOpenDocument = async (docId) => {
        try {
            const linkData = await getDocumentViewLink(docId);
            const url = linkData?.viewUrl || linkData?.url;
            if (url) {
                const fullUrl = url.startsWith("http")
                    ? url
                    : `${import.meta.env.VITE_API_BASE_URL || "http://localhost:8080"}${url}`;
                window.open(fullUrl, "_blank", "noopener,noreferrer");
            } else {
                alert("Document link unavailable.");
            }
        } catch (err) {
            alert(err.response?.data?.message || "Unable to generate document link.");
        }
    };

    const handleComplete = async (e) => {
        e.preventDefault();

        try {
            setSaving(true);
            const payload = {
                resolutionNotes: resolution,
                ...(cost !== "" && !Number.isNaN(Number(cost)) ? { cost: Number(cost) } : {}),
            };
            if (order?.type === "CALIBRATION") {
                payload.isCalibration = true;
                payload.calibrationResult = calResult;
                if (calDate) payload.calibrationDate = calDate;
                if (nextCalDate) payload.nextCalibrationDate = nextCalDate;
                if (performedBy) payload.performedBy = performedBy;
                if (calNotes) payload.calibrationNotes = calNotes;
            }
            await completeWorkOrder(id, payload);
            await loadOrder();
            alert("Work order completed successfully.");
        } catch (err) {
            alert(err.response?.data?.message || "Unable to complete work.");
        } finally {
            setSaving(false);
        }
    };

    const handleAddLog = async (e) => {
        e.preventDefault();

        if (!notes.trim()) return;

        try {
            setSaving(true);
            await addServiceLog(id, notes);
            setNotes("");
            await loadOrder();
            alert("Service log added successfully.");
        } catch (err) {
            alert(err.response?.data?.message || "Unable to add service log.");
        } finally {
            setSaving(false);
        }
    };


    const handleAssignTechnician = async (e) => {
        e.preventDefault();

        if (!selectedTechnician) {
            alert("Please select a technician.");
            return;
        }

        try {
            setSaving(true);

            await assignTechnician(
                id,
                Number(selectedTechnician),
                assignmentNotes
            );

            setAssignmentNotes("");

            await loadOrder();
            await loadTechnicians();

            alert("Technician assigned successfully.");
        } catch (err) {
            alert(
                err.response?.data?.message ||
                "Unable to assign technician."
            );
        } finally {
            setSaving(false);
        }
    };


    if (loading) return <p>Loading work order...</p>;
    if (error) return <p className="maintenance-error">{error}</p>;
    if (!order) return <p>Work order not found.</p>;

    return (
        <div className="maintenance-page">
            <div className="maintenance-page-header">
                <div>
                    <h1>Work Order Details</h1>
                    <p>{order.workOrderNumber}</p>
                </div>

                <button
                    className="maintenance-refresh-btn"
                    onClick={() =>
                        navigate("/dashboard/maintenance/work-orders")
                    }
                >
                    Back to Work Orders
                </button>
            </div>

            <div className="maintenance-detail-card">
                <h2>{order.title}</h2>

                <p>{order.description || "No description provided."}</p>

                <hr />

                <h3>Equipment Information</h3>
                <p><strong>Equipment:</strong> {order.equipmentName}</p>
                <p><strong>Asset Tag:</strong> {order.assetTag || "N/A"}</p>

                <hr />

                <h3>Work Order Information</h3>
                <p><strong>Type:</strong> {order.type}</p>
                <p><strong>Status:</strong> {order.status}</p>
                <p><strong>Priority:</strong> {order.priority}</p>
                <p><strong>Expected Start:</strong> {order.expectedStartDate ? new Date(order.expectedStartDate).toLocaleString() : "N/A"}</p>
                <p><strong>Expected End:</strong> {order.expectedEndDate ? new Date(order.expectedEndDate).toLocaleString() : "N/A"}</p>
                <p><strong>Assigned Technician:</strong> {order.assignedTechnicianName || "Not assigned"}</p>
                <p><strong>Created By:</strong> {order.createdByName || "N/A"}</p>
                <p><strong>Estimated / Recorded Cost:</strong> ₹{order.cost ?? 0}</p>


                {["OPEN", "ASSIGNED"].includes(order.status) && (
                    <div className="maintenance-assignment-section">
                        <hr />

                        <h3>Assign Technician</h3>

                        {technicianError && (
                            <p className="maintenance-error">
                                {technicianError}
                            </p>
                        )}

                        <form onSubmit={handleAssignTechnician}>
                            <label>Select Technician</label>

                            <select
                                value={selectedTechnician}
                                onChange={(e) => setSelectedTechnician(e.target.value)}
                                required
                            >
                                <option value="">Choose a technician</option>

                                {technicians.map((technician) => (
                                    <option
                                        key={technician.id}
                                        value={technician.id}
                                    >
                                        {technician.fullName} ({technician.email})
                                    </option>
                                ))}
                            </select>

                            <label>Assignment Notes</label>

                            <textarea
                                value={assignmentNotes}
                                onChange={(e) => setAssignmentNotes(e.target.value)}
                                placeholder="Enter assignment instructions (optional)..."
                            />

                            <button
                                type="submit"
                                className="maintenance-primary-btn"
                                disabled={saving || technicians.length === 0}
                            >
                                {saving ? "Assigning..." : "Assign Technician"}
                            </button>
                        </form>
                    </div>
                )}

                <hr />

                <h3>Maintenance Actions</h3>

                <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", marginBottom: "1rem" }}>
                    {["OPEN", "ASSIGNED"].includes(order.status) && (
                        <button
                            className="maintenance-primary-btn"
                            disabled={saving}
                            onClick={handleStart}
                        >
                            Preview & Start Work
                        </button>
                    )}

                    {order.status === "IN_PROGRESS" && (
                        <button
                            type="button"
                            className="maintenance-refresh-btn"
                            disabled={saving}
                            onClick={() => setExtendOpen(!extendOpen)}
                        >
                            {extendOpen ? "Hide Extend Form" : "Extend End Date"}
                        </button>
                    )}

                    {["OPEN", "ASSIGNED", "IN_PROGRESS"].includes(order.status) && (
                        <button
                            type="button"
                            className="maintenance-refresh-btn"
                            style={{ backgroundColor: "#fee2e2", color: "#991b1b" }}
                            disabled={saving}
                            onClick={handleCancel}
                        >
                            Cancel Work Order
                        </button>
                    )}
                </div>

                {startPreview && (
                    <div
                        style={{
                            border: "1px solid #f59e0b",
                            backgroundColor: "#fffbeb",
                            padding: "1rem",
                            borderRadius: "8px",
                            marginBottom: "1rem",
                        }}
                    >
                        <h4 style={{ marginTop: 0 }}>
                            Start Maintenance Impact Preview ({startPreview.totalConflictedBookings || 0} conflicted bookings)
                        </h4>
                        {startPreview.conflictedBookings?.length > 0 ? (
                            <ul style={{ fontSize: "0.875rem", paddingLeft: "1.25rem" }}>
                                {startPreview.conflictedBookings.map((b) => (
                                    <li key={b.bookingId}>
                                        Booking #{b.bookingId} — {b.userName} ({new Date(b.startTime).toLocaleString()} - {new Date(b.endTime).toLocaleString()}) [{b.status}]
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p style={{ fontSize: "0.875rem" }}>No overlapping active bookings will be affected.</p>
                        )}
                        <div style={{ display: "flex", gap: "0.5rem" }}>
                            <button
                                type="button"
                                className="maintenance-primary-btn"
                                disabled={saving}
                                onClick={confirmStartWork}
                            >
                                Confirm Start Work
                            </button>
                            <button
                                type="button"
                                className="maintenance-refresh-btn"
                                onClick={() => setStartPreview(null)}
                            >
                                Close Preview
                            </button>
                        </div>
                    </div>
                )}

                {extendOpen && order.status === "IN_PROGRESS" && (
                    <form onSubmit={handleExtend} style={{ marginBottom: "1rem", padding: "0.75rem", border: "1px solid #e2e8f0", borderRadius: "8px" }}>
                        <label>New Expected End Date & Time</label>
                        <input
                            type="datetime-local"
                            value={newEndDate}
                            onChange={(e) => setNewEndDate(e.target.value)}
                            required
                        />
                        <label>Reason for Extension</label>
                        <input
                            type="text"
                            value={extendReason}
                            onChange={(e) => setExtendReason(e.target.value)}
                            placeholder="Waiting on replacement component..."
                        />
                        <button type="submit" className="maintenance-primary-btn" disabled={saving}>
                            Save Extended End Date
                        </button>
                    </form>
                )}

                {order.status === "IN_PROGRESS" && (
                    <form onSubmit={handleComplete}>
                        <label>Resolution Notes</label>
                        <textarea
                            value={resolution}
                            onChange={(e) => setResolution(e.target.value)}
                            placeholder="Describe the maintenance completed..."
                            required
                        />

                        <label>Actual Maintenance Cost (₹)</label>
                        <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={cost}
                            onChange={(e) => setCost(e.target.value)}
                            placeholder="e.g. 2500"
                        />

                        {order.type === "CALIBRATION" && (
                            <div style={{ marginTop: "0.75rem", padding: "0.75rem", backgroundColor: "#f8fafc", borderRadius: "8px" }}>
                                <h4 style={{ marginTop: 0 }}>Calibration Result Details</h4>
                                <label>Result</label>
                                <select value={calResult} onChange={(e) => setCalResult(e.target.value)}>
                                    <option value="PASS">PASS</option>
                                    <option value="CONDITIONAL">CONDITIONAL</option>
                                    <option value="FAIL">FAIL</option>
                                </select>
                                <label>Calibration Date</label>
                                <input type="date" value={calDate} onChange={(e) => setCalDate(e.target.value)} />
                                <label>Next Calibration Date</label>
                                <input type="date" value={nextCalDate} onChange={(e) => setNextCalDate(e.target.value)} />
                                <label>Performed By</label>
                                <input type="text" value={performedBy} onChange={(e) => setPerformedBy(e.target.value)} placeholder="Technician / Lab Agency" />
                                <label>Calibration Notes</label>
                                <input type="text" value={calNotes} onChange={(e) => setCalNotes(e.target.value)} placeholder="NIST traceable reference..." />
                            </div>
                        )}

                        <button
                            className="maintenance-primary-btn"
                            disabled={saving}
                            style={{ marginTop: "0.75rem" }}
                        >
                            Complete Work
                        </button>
                    </form>
                )}
            </div>

            <div className="maintenance-detail-card">
                <h3>Equipment Reports & Certificates</h3>
                {documents.length ? (
                    <ul style={{ paddingLeft: "1.25rem", marginBottom: "1rem" }}>
                        {documents.map((doc) => (
                            <li key={doc.id} style={{ marginBottom: "0.4rem" }}>
                                <span>{doc.title || doc.fileName || `Document #${doc.id}`}</span>{" "}
                                <button
                                    type="button"
                                    className="maintenance-refresh-btn"
                                    style={{ marginLeft: "0.5rem", padding: "0.2rem 0.6rem" }}
                                    onClick={() => handleOpenDocument(doc.id)}
                                >
                                    View File
                                </button>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p>No maintenance documents uploaded for this equipment yet.</p>
                )}
                <form onSubmit={handleUploadDocument} style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
                    <input
                        type="text"
                        value={docTitle}
                        onChange={(e) => setDocTitle(e.target.value)}
                        placeholder="Report / Certificate Title"
                    />
                    <input
                        type="file"
                        onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                        required
                    />
                    <button type="submit" className="maintenance-primary-btn" disabled={uploadingDoc || !docFile}>
                        {uploadingDoc ? "Uploading..." : "Upload Document"}
                    </button>
                </form>
            </div>

            <div className="maintenance-detail-card">
                <h3>Service Logs</h3>

                {order.serviceLogs?.length ? (
                    order.serviceLogs.map((log) => (
                        <div key={log.id} className="maintenance-log-item">
                            <strong>{log.action}</strong>
                            <p>{log.notes}</p>
                            <small>
                                {log.authorName || "System"} |{" "}
                                {log.timestamp
                                    ? new Date(log.timestamp).toLocaleString()
                                    : ""}
                            </small>
                        </div>
                    ))
                ) : (
                    <p>No service logs available.</p>
                )}

                {order.status !== "COMPLETED" &&
                    order.status !== "CANCELLED" && (
                        <form onSubmit={handleAddLog}>
                            <h4>Add Service Log</h4>

                            <textarea
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder="Enter maintenance activity..."
                                required
                            />

                            <button
                                className="maintenance-primary-btn"
                                disabled={saving}
                            >
                                Add Log
                            </button>
                        </form>
                    )}
            </div>
        </div>
    );
}
