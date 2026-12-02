import api from "./api";

export const getMyNotifications = (params = {}) =>
  api.get("/api/notifications", {
    params: {
      page: params.page ?? 0,
      size: params.size ?? 15,
      type: params.type || undefined,
      unreadOnly: params.unreadOnly ?? false,
    },
  });

export const getUnreadNotificationCount = () =>
  api.get("/api/notifications/unread-count");

export const markNotificationAsRead = (id) =>
  api.patch(`/api/notifications/${id}/read`);

export const markAllNotificationsAsRead = () =>
  api.patch("/api/notifications/read-all");

export const getNotificationPreferences = () =>
  api.get("/api/notifications/preferences");

export const updateNotificationPreferences = (data) =>
  api.put("/api/notifications/preferences", data);

export const getMyDeviceTokens = () =>
  api.get("/api/notifications/devices");

export const registerDeviceToken = (data) =>
  api.post("/api/notifications/devices", data);

export const removeDeviceToken = (token) =>
  api.delete("/api/notifications/devices", { params: { token } });
