
import React, { useCallback, useEffect, useMemo, useState } from "react";
import api from "../../services/api";
import {
    FiActivity,
    FiCalendar,
    FiCheckCircle,
    FiClock,
    FiPlus,
    FiRefreshCw,
    FiSearch,
    FiX,
    FiAlertTriangle,
} from "react-icons/fi";

import {
    uploadEquipmentDocument,
    getEquipmentDocuments,
    getDocumentViewLink,
} from "../../services/maintenanceApi";

const emptyForm = {
    calibrationDate: new Date().toISOString().slice(0, 10),
    nextCalibrationDate: "",
    result: "PASSED",
    performedBy: "",
    notes: "",
};

const statusLabel = {
    NONE: "Not Calibrated",
    VALID: "Valid",
    DUE_SOON: "Due Soon",
    EXPIRED: "Expired",
};

export default function CalibrationRecords() {
    const [equipment, setEquipment] = useState([]);
    const [records, setRecords] = useState([]);
    const [documents, setDocuments] = useState([]);
    const [selectedEquipment, setSelectedEquipment] = useState(null);
    const [certFile, setCertFile] = useState(null);
    const [docTitle, setDocTitle] = useState("");
    const [docFile, setDocFile] = useState(null);
    const [uploadingDoc, setUploadingDoc] = useState(false);

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("ALL");

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const [showModal, setShowModal] = useState(false);
    const [form, setForm] = useState(emptyForm);

    const loadEquipment = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const response = await api.get("/api/calibration/overview", {
                params: {
                    page: 0,
                    size: 100,
                    sortBy: "daysUntilDue",
                    sortDir: "asc",
                },
            });

            const data = response.data;
            const list = Array.isArray(data)
                ? data
                : data?.content || [];

            setEquipment(list);
        } catch (err) {
            console.error("Calibration overview error:", err);
            setError(
                err.response?.data?.message ||
                "Unable to load calibration equipment. Please check your connection."
            );
        } finally {
            setLoading(false);
        }
    }, []);

    const loadRecords = useCallback(async (equipmentId) => {
        if (!equipmentId) {
            setRecords([]);
            setDocuments([]);
            return;
        }

        try {
            const [calRes, docsRes] = await Promise.all([
                api.get(`/api/equipment/${equipmentId}/calibrations`),
                getEquipmentDocuments(equipmentId).catch(() => []),
            ]);

            setRecords(Array.isArray(calRes.data) ? calRes.data : []);
            setDocuments(Array.isArray(docsRes) ? docsRes : []);
        } catch (err) {
            console.error("Calibration records error:", err);
            setRecords([]);
            setDocuments([]);
            setError(
                err.response?.data?.message ||
                "Unable to load calibration history."
            );
        }
    }, []);

    useEffect(() => {
        loadEquipment();
    }, [loadEquipment]);

    const filteredEquipment = useMemo(() => {
        return equipment.filter((item) => {
            const keyword = search.toLowerCase().trim();

            const matchesSearch =
                !keyword ||
                item.equipmentName?.toLowerCase().includes(keyword) ||
                item.assetTag?.toLowerCase().includes(keyword) ||
                item.model?.toLowerCase().includes(keyword);

            const matchesStatus =
                statusFilter === "ALL" ||
                item.calibrationState === statusFilter;

            return matchesSearch && matchesStatus;
        });
    }, [equipment, search, statusFilter]);

    const stats = useMemo(() => ({
        total: equipment.length,
        valid: equipment.filter(
            (e) => e.calibrationState === "VALID"
        ).length,
        dueSoon: equipment.filter(
            (e) => e.calibrationState === "DUE_SOON"
        ).length,
        expired: equipment.filter(
            (e) => e.calibrationState === "EXPIRED"
        ).length,
        notCalibrated: equipment.filter(
            (e) => e.calibrationState === "NONE"
        ).length,
    }), [equipment]);

    const openEquipment = async (item) => {
        setSelectedEquipment(item);
        setRecords([]);
        setError("");
        await loadRecords(item.equipmentId);
    };

    const openAddModal = (item) => {
        setSelectedEquipment(item);
        setForm(emptyForm);
        setSuccess("");
        setError("");
        setShowModal(true);
    };

    const closeModal = () => {
        if (saving) return;
        setShowModal(false);
    };

    const handleFormChange = (e) => {
        const { name, value } = e.target;

        setForm((previous) => ({
            ...previous,
            [name]: value,
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!selectedEquipment) return;

        if (
            form.nextCalibrationDate &&
            form.nextCalibrationDate < form.calibrationDate
        ) {
            setError(
                "Next calibration date cannot be before the calibration date."
            );
            return;
        }

        setSaving(true);
        setError("");
        setSuccess("");

        try {
            let uploadedUrl = null;
            if (certFile) {
                const uploadedDoc = await uploadEquipmentDocument(
                    selectedEquipment.equipmentId,
                    `Calibration Certificate (${form.calibrationDate})`,
                    certFile
                );
                if (uploadedDoc?.id) {
                    const linkData = await getDocumentViewLink(uploadedDoc.id).catch(() => null);
                    uploadedUrl = linkData?.viewUrl || uploadedDoc?.fileUrl || null;
                }
            }

            await api.post(
                `/api/equipment/${selectedEquipment.equipmentId}/calibrations`,
                {
                    calibrationDate: form.calibrationDate,
                    nextCalibrationDate:
                        form.nextCalibrationDate || null,
                    result: form.result,
                    performedBy: form.performedBy.trim() || null,
                    certificateUrl: uploadedUrl,
                    notes: form.notes.trim() || null,
                }
            );

            setSuccess("Calibration record added successfully.");
            setShowModal(false);
            setForm(emptyForm);
            setCertFile(null);

            await loadEquipment();

            if (selectedEquipment) {
                await loadRecords(selectedEquipment.equipmentId);
            }
        } catch (err) {
            console.error("Saving calibration failed:", err);

            setError(
                err.response?.data?.message ||
                err.response?.data?.detail ||
                "Unable to save calibration record. Check your permissions and try again."
            );
        } finally {
            setSaving(false);
        }
    };

    const formatDate = (date) => {
        if (!date) return "—";

        return new Date(`${date}T00:00:00`).toLocaleDateString(
            "en-IN",
            {
                day: "2-digit",
                month: "short",
                year: "numeric",
            }
        );
    };

    const handleUploadDocument = async (e) => {
        e.preventDefault();
        if (!docFile || !selectedEquipment) return;
        try {
            setUploadingDoc(true);
            setError("");
            await uploadEquipmentDocument(
                selectedEquipment.equipmentId,
                docTitle || docFile.name,
                docFile
            );
            setDocTitle("");
            setDocFile(null);
            await loadRecords(selectedEquipment.equipmentId);
            setSuccess("Document uploaded successfully.");
        } catch (err) {
            setError(err.response?.data?.message || "Unable to upload document.");
        } finally {
            setUploadingDoc(false);
        }
    };

    const handleViewDocument = async (docId) => {
        try {
            const linkData = await getDocumentViewLink(docId);
            const url = linkData?.viewUrl || linkData?.url;
            if (url) {
                const fullUrl = url.startsWith("http")
                    ? url
                    : `${import.meta.env.VITE_API_BASE_URL || "http://localhost:8080"}${url}`;
                window.open(fullUrl, "_blank", "noopener,noreferrer");
            }
        } catch (err) {
            setError(err.response?.data?.message || "Unable to open document link.");
        }
    };

    const getStatusClass = (status) => {
        return `calibration-status ${String(
            status || "none"
        ).toLowerCase()}`;
    };

    return (
        <div className="calibration-page">
            <div className="calibration-page-header">
                <div>
                    <div className="calibration-eyebrow">
                        EQUIPMENT MANAGEMENT
                    </div>
                    <h1>Calibration Records</h1>
                    <p>
                        Track calibration history, monitor validity and
                        maintain equipment compliance.
                    </p>
                </div>

                <button
                    className="calibration-refresh-btn"
                    onClick={loadEquipment}
                    disabled={loading}
                >
                    <FiRefreshCw />
                    Refresh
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

            {success && (
                <div className="calibration-alert success">
                    <FiCheckCircle />
                    {success}
                    <button onClick={() => setSuccess("")}>
                        <FiX />
                    </button>
                </div>
            )}

            <div className="calibration-stats-grid">
                <div className="calibration-stat-card">
                    <div className="calibration-stat-icon blue">
                        <FiActivity />
                    </div>
                    <div>
                        <span>Total Equipment</span>
                        <h2>{stats.total}</h2>
                    </div>
                </div>

                <div className="calibration-stat-card">
                    <div className="calibration-stat-icon green">
                        <FiCheckCircle />
                    </div>
                    <div>
                        <span>Calibration Valid</span>
                        <h2>{stats.valid}</h2>
                    </div>
                </div>

                <div className="calibration-stat-card">
                    <div className="calibration-stat-icon orange">
                        <FiClock />
                    </div>
                    <div>
                        <span>Due Soon</span>
                        <h2>{stats.dueSoon}</h2>
                    </div>
                </div>

                <div className="calibration-stat-card">
                    <div className="calibration-stat-icon red">
                        <FiAlertTriangle />
                    </div>
                    <div>
                        <span>Expired</span>
                        <h2>{stats.expired}</h2>
                    </div>
                </div>

                <div className="calibration-stat-card">
                    <div className="calibration-stat-icon gray">
                        <FiCalendar />
                    </div>
                    <div>
                        <span>Not Calibrated</span>
                        <h2>{stats.notCalibrated}</h2>
                    </div>
                </div>
            </div>

            <div className="calibration-table-card">
                <div className="calibration-section-header">
                    <div>
                        <h2>Equipment Calibration Overview</h2>
                        <p>
                            Select equipment to view its calibration history.
                        </p>
                    </div>
                </div>

                <div className="calibration-toolbar">
                    <div className="calibration-search">
                        <FiSearch />
                        <input
                            type="text"
                            placeholder="Search equipment, asset tag or model..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </div>

                    <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                    >
                        <option value="ALL">All Calibration Statuses</option>
                        <option value="VALID">Valid</option>
                        <option value="DUE_SOON">Due Soon</option>
                        <option value="EXPIRED">Expired</option>
                        <option value="NONE">Not Calibrated</option>
                    </select>
                </div>

                {loading ? (
                    <div className="calibration-empty">
                        Loading calibration information...
                    </div>
                ) : filteredEquipment.length === 0 ? (
                    <div className="calibration-empty">
                        <FiSearch size={30} />
                        <h3>No equipment found</h3>
                        <p>
                            Try changing your search or calibration status filter.
                        </p>
                    </div>
                ) : (
                    <div className="calibration-table-wrapper">
                        <table className="calibration-table">
                            <thead>
                            <tr>
                                <th>Equipment</th>
                                <th>Asset Tag</th>
                                <th>Department</th>
                                <th>Last Calibration</th>
                                <th>Next Due Date</th>
                                <th>Status</th>
                                <th>Action</th>
                            </tr>
                            </thead>

                            <tbody>
                            {filteredEquipment.map((item) => (
                                <tr key={item.equipmentId}>
                                    <td>
                                        <strong>{item.equipmentName}</strong>
                                        <small>{item.model || "—"}</small>
                                    </td>

                                    <td>{item.assetTag || "—"}</td>

                                    <td>{item.departmentName || "—"}</td>

                                    <td>
                                        {formatDate(item.latestCalibrationDate)}
                                    </td>

                                    <td>{formatDate(item.nextDueDate)}</td>

                                    <td>
                      <span
                          className={getStatusClass(
                              item.calibrationState
                          )}
                      >
                        {statusLabel[item.calibrationState] ||
                            item.calibrationState}
                      </span>
                                    </td>

                                    <td>
                                        <div className="calibration-actions">
                                            <button
                                                className="calibration-view-btn"
                                                onClick={() => openEquipment(item)}
                                            >
                                                History
                                            </button>

                                            <button
                                                className="calibration-add-btn"
                                                onClick={() => openAddModal(item)}
                                            >
                                                <FiPlus />
                                                Add Record
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {selectedEquipment && !showModal && (
                <div className="calibration-table-card calibration-history-card">
                    <div className="calibration-section-header">
                        <div>
                            <h2>
                                Calibration History: {selectedEquipment.equipmentName}
                            </h2>
                            <p>
                                Asset Tag: {selectedEquipment.assetTag || "—"}
                            </p>
                        </div>

                        <button
                            className="calibration-close-btn"
                            onClick={() => {
                                setSelectedEquipment(null);
                                setRecords([]);
                            }}
                        >
                            <FiX />
                            Close
                        </button>
                    </div>

                    {records.length === 0 ? (
                        <div className="calibration-empty">
                            <FiCalendar size={28} />
                            <h3>No calibration records</h3>
                            <p>
                                No previous calibration history is available for
                                this equipment.
                            </p>
                            <button
                                className="calibration-add-btn"
                                onClick={() => openAddModal(selectedEquipment)}
                            >
                                <FiPlus />
                                Add First Record
                            </button>
                        </div>
                    ) : (
                        <div className="calibration-table-wrapper">
                            <table className="calibration-table">
                                <thead>
                                <tr>
                                    <th>Calibration Date</th>
                                    <th>Next Due Date</th>
                                    <th>Result</th>
                                    <th>Performed By</th>
                                    <th>Notes</th>
                                </tr>
                                </thead>

                                <tbody>
                                {records.map((record) => (
                                    <tr key={record.id}>
                                        <td>
                                            {formatDate(record.calibrationDate)}
                                        </td>
                                        <td>
                                            {formatDate(record.nextCalibrationDate)}
                                        </td>
                                        <td>
                        <span
                            className={`calibration-status ${
                                record.result?.toLowerCase() === "passed"
                                    ? "valid"
                                    : "expired"
                            }`}
                        >
                          {record.result || "—"}
                        </span>
                                        </td>
                                        <td>{record.performedBy || "—"}</td>
                                        <td>{record.notes || "—"}</td>
                                    </tr>
                                ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    <div style={{ marginTop: "1.5rem", borderTop: "1px solid #e2e8f0", paddingTop: "1rem" }}>
                        <h3 style={{ marginBottom: "0.5rem" }}>Calibration Certificates & Documents</h3>
                        {documents.length > 0 ? (
                            <ul style={{ paddingLeft: "1.25rem", marginBottom: "0.75rem" }}>
                                {documents.map((doc) => (
                                    <li key={doc.id} style={{ marginBottom: "0.4rem" }}>
                                        <span>{doc.title || doc.fileName || `Document #${doc.id}`}</span>{" "}
                                        <button
                                            type="button"
                                            className="calibration-view-btn"
                                            style={{ marginLeft: "0.5rem", padding: "0.2rem 0.6rem" }}
                                            onClick={() => handleViewDocument(doc.id)}
                                        >
                                            View File
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p style={{ color: "#64748b", fontSize: "0.875rem", marginBottom: "0.75rem" }}>
                                No uploaded calibration certificates for this equipment.
                            </p>
                        )}
                        <form onSubmit={handleUploadDocument} style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
                            <input
                                type="text"
                                placeholder="Certificate / Report title"
                                value={docTitle}
                                onChange={(e) => setDocTitle(e.target.value)}
                            />
                            <input
                                type="file"
                                onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                                required
                            />
                            <button type="submit" className="calibration-add-btn" disabled={uploadingDoc || !docFile}>
                                {uploadingDoc ? "Uploading..." : "Upload Document"}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {showModal && selectedEquipment && (
                <div
                    className="calibration-modal-overlay"
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget) closeModal();
                    }}
                >
                    <div className="calibration-modal">
                        <div className="calibration-modal-header">
                            <div>
                                <h2>Add Calibration Record</h2>
                                <p>{selectedEquipment.equipmentName}</p>
                            </div>

                            <button
                                onClick={closeModal}
                                disabled={saving}
                                aria-label="Close"
                            >
                                <FiX />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit}>
                            <div className="calibration-form-grid">
                                <label>
                                    Calibration Date *
                                    <input
                                        type="date"
                                        name="calibrationDate"
                                        value={form.calibrationDate}
                                        max={new Date().toISOString().slice(0, 10)}
                                        onChange={handleFormChange}
                                        required
                                    />
                                </label>

                                <label>
                                    Next Calibration Due
                                    <input
                                        type="date"
                                        name="nextCalibrationDate"
                                        value={form.nextCalibrationDate}
                                        min={form.calibrationDate}
                                        onChange={handleFormChange}
                                    />
                                </label>

                                <label>
                                    Calibration Result *
                                    <select
                                        name="result"
                                        value={form.result}
                                        onChange={handleFormChange}
                                        required
                                    >
                                        <option value="PASSED">Passed</option>
                                        <option value="FAILED">Failed</option>
                                        <option value="CONDITIONAL">Conditional</option>
                                    </select>
                                </label>

                                <label>
                                    Performed By
                                    <input
                                        type="text"
                                        name="performedBy"
                                        placeholder="Technician name"
                                        maxLength={150}
                                        value={form.performedBy}
                                        onChange={handleFormChange}
                                    />
                                </label>

                                <label className="full-width">
                                    Calibration Certificate (optional PDF/Image)
                                    <input
                                        type="file"
                                        accept=".pdf,.png,.jpg,.jpeg"
                                        onChange={(e) => setCertFile(e.target.files?.[0] || null)}
                                    />
                                </label>

                                <label className="full-width">
                                    Notes
                                    <textarea
                                        name="notes"
                                        rows="4"
                                        maxLength={2000}
                                        placeholder="Enter calibration observations, results or remarks..."
                                        value={form.notes}
                                        onChange={handleFormChange}
                                    />
                                </label>
                            </div>

                            <div className="calibration-modal-footer">
                                <button
                                    type="button"
                                    className="calibration-cancel-btn"
                                    onClick={closeModal}
                                    disabled={saving}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="calibration-submit-btn"
                                    disabled={saving}
                                >
                                    {saving ? "Saving..." : "Save Calibration Record"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
