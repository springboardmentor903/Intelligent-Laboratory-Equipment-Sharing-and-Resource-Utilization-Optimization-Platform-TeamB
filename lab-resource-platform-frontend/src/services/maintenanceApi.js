
import api from "./api";

// Fetch equipment available to the logged-in Lab Manager
export const getMaintenanceEquipment = async () => {
    const response = await api.get("/api/equipment");
    return Array.isArray(response.data)
        ? response.data
        : response.data.content || [];
};

// Create a new work order
export const createWorkOrder = async (workOrderData) => {
    const response = await api.post(
        "/api/maintenance/work-orders",
        workOrderData
    );
    return response.data;
};

// Fetch all work orders
export const getWorkOrders = async (params = {}) => {
    const response = await api.get(
        "/api/maintenance/work-orders",
        { params }
    );
    return response.data;
};

// Fetch one work order
export const getWorkOrderById = async (id) => {
    const response = await api.get(
        `/api/maintenance/work-orders/${id}`
    );
    return response.data;
};


export const startWorkOrder = async (id) => {
    const response = await api.post(
        `/api/maintenance/work-orders/${id}/start`
    );
    return response.data;
};

export const completeWorkOrder = async (id, data) => {
    const response = await api.post(
        `/api/maintenance/work-orders/${id}/complete`,
        data
    );
    return response.data;
};

export const addServiceLog = async (id, note) => {
    const response = await api.post(
        `/api/maintenance/work-orders/${id}/logs`,
        { note }
    );
    return response.data;
};


export const getEligibleTechnicians = async (workOrderId) => {
    const response = await api.get(
        `/api/maintenance/work-orders/${workOrderId}/eligible-technicians`
    );
    return response.data;
};

export const assignTechnician = async (
    workOrderId,
    technicianId,
    notes = ""
) => {
    const response = await api.post(
        `/api/maintenance/work-orders/${workOrderId}/assign`,
        {
            technicianId,
            notes
        }
    );
    return response.data;
};

// Submit a maintenance request
export const submitMaintenanceRequest = async (requestData) => {
    const response = await api.post(
        "/api/maintenance/requests",
        requestData
    );
    return response.data;
};

// Fetch requests submitted by the logged-in user
export const getMyMaintenanceRequests = async (params = {}) => {
    const response = await api.get(
        "/api/maintenance/requests/my",
        { params }
    );
    return response.data;
};

// Fetch the maintenance request queue for Lab Managers
export const getMaintenanceRequestQueue = async (params = {}) => {
    const response = await api.get(
        "/api/maintenance/requests/queue",
        { params }
    );
    return response.data;
};

// Approve a maintenance request
export const approveMaintenanceRequest = async (id, remarks = "") => {
    const response = await api.post(
        `/api/maintenance/requests/${id}/approve`,
        { remarks }
    );
    return response.data;
};

// Reject a maintenance request
export const rejectMaintenanceRequest = async (id, remarks = "") => {
    const response = await api.post(
        `/api/maintenance/requests/${id}/reject`,
        { remarks }
    );
    return response.data;
};

// Preview overlapping bookings before starting a work order
export const previewStartWorkOrder = async (id) => {
    const response = await api.post(`/api/maintenance/work-orders/${id}/start-preview`);
    return response.data;
};

// Extend work order expected end date
export const extendWorkOrder = async (id, payload) => {
    const response = await api.post(`/api/maintenance/work-orders/${id}/extend`, payload);
    return response.data;
};

// Cancel a work order
export const cancelWorkOrder = async (id, payload = {}) => {
    const response = await api.post(`/api/maintenance/work-orders/${id}/cancel`, payload);
    return response.data;
};

// Preventive Maintenance Schedules
export const getMaintenanceSchedules = async (params = {}) => {
    const response = await api.get("/api/maintenance/schedules", { params });
    return response.data;
};

export const createMaintenanceSchedule = async (payload) => {
    const response = await api.post("/api/maintenance/schedules", payload);
    return response.data;
};

export const activateMaintenanceSchedule = async (id) => {
    const response = await api.patch(`/api/maintenance/schedules/${id}/activate`);
    return response.data;
};

export const deactivateMaintenanceSchedule = async (id) => {
    const response = await api.patch(`/api/maintenance/schedules/${id}/deactivate`);
    return response.data;
};

// Downtime analytics summary
export const getDowntimeSummary = async (params = {}) => {
    const response = await api.get("/api/maintenance/analytics/downtime", { params });
    return response.data;
};

// Equipment maintenance history
export const getEquipmentMaintenanceHistory = async (equipmentId, params = {}) => {
    const response = await api.get(`/api/maintenance/equipment/${equipmentId}/history`, { params });
    return response.data;
};

// Upload maintenance/calibration document to equipment
export const uploadEquipmentDocument = async (equipmentId, title, file) => {
    const formData = new FormData();
    formData.append("equipmentId", String(equipmentId));
    if (title) formData.append("title", title);
    formData.append("file", file);
    const response = await api.post("/api/documents/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
    });
    return response.data;
};

export const getEquipmentDocuments = async (equipmentId) => {
    const response = await api.get(`/api/equipment/${equipmentId}/documents`);
    return response.data;
};

export const getDocumentViewLink = async (documentId) => {
    const response = await api.get(`/api/documents/${documentId}/link`);
    return response.data;
};