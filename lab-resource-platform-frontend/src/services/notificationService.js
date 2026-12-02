
import api from "./api";

const BASE_URL = "/api/notifications";

const notificationService = {
  // Get notifications with pagination and optional filters
  getNotifications: async ({
    page = 0,
    size = 20,
    type,
    unreadOnly = false,
  } = {}) => {
    const params = { page, size, sort: "createdAt,desc", unreadOnly };

    if (type) {
      params.type = type;
    }

    const response = await api.get(BASE_URL, { params });
    return response.data;
  },

  // Get unread notification count
  getUnreadCount: async () => {
    const response = await api.get(`${BASE_URL}/unread-count`);
    return response.data.unreadCount;
  },

  // Mark an individual notification as read
  markAsRead: async (id) => {
    await api.patch(`${BASE_URL}/${id}/read`);
  },

  // Mark all notifications as read
  markAllAsRead: async () => {
    const response = await api.patch(`${BASE_URL}/read-all`);
    return response.data;
  },

  // Get notification preferences
  getPreferences: async () => {
    const response = await api.get(`${BASE_URL}/preferences`);
    return response.data;
  },

  // Update notification preferences
  updatePreferences: async (preferences) => {
    const response = await api.put(
      `${BASE_URL}/preferences`,
      preferences
    );
    return response.data;
  },

  // Get registered browser devices
  getDevices: async () => {
    const response = await api.get(`${BASE_URL}/devices`);
    return response.data;
  },

  // Register a browser push token
  registerDevice: async ({ token, platform, deviceName }) => {
    const response = await api.post(`${BASE_URL}/devices`, {
      token,
      platform,
      deviceName,
    });
    return response.data;
  },

  // Remove a registered browser push token
  removeDevice: async (token) => {
    await api.delete(
      `${BASE_URL}/devices/${encodeURIComponent(token)}`
    );
  },
};

export default notificationService;
