import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useToast } from "../../context/ToastContext";
import {
  getMyNotifications,
  getUnreadNotificationCount,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  getNotificationPreferences,
  updateNotificationPreferences,
  getMyDeviceTokens,
  registerDeviceToken,
  removeDeviceToken,
} from "../../services/notificationApi";
import {
  FiBell,
  FiCheck,
  FiCheckCircle,
  FiClock,
  FiMail,
  FiMessageSquare,
  FiSmartphone,
  FiSettings,
  FiRefreshCw,
  FiTrash2,
  FiPlus,
  FiAlertTriangle,
} from "react-icons/fi";

const NOTIFICATION_TYPES = [
  { value: "", label: "All Types" },
  { value: "BOOKING", label: "Bookings" },
  { value: "MAINTENANCE", label: "Maintenance" },
  { value: "CALIBRATION", label: "Calibration" },
  { value: "SHARING", label: "Sharing" },
  { value: "WAITLIST", label: "Waitlist" },
  { value: "IDLE_EQUIPMENT", label: "Idle Equipment" },
  { value: "BILLING", label: "Billing & Invoices" },
];

export default function NotificationsCenterPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get("tab") === "preferences" ? "preferences" : "alerts";

  const [activeTab, setActiveTab] = useState(initialTab);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);

  // Preferences state
  const [prefs, setPrefs] = useState({
    emailEnabled: true,
    smsEnabled: false,
    pushEnabled: false,
    inAppEnabled: true,
    updatedAt: null,
  });
  const [loadingPrefs, setLoadingPrefs] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Device tokens state
  const [devices, setDevices] = useState([]);
  const [newDevice, setNewDevice] = useState({ token: "", platform: "WEB", deviceName: "" });
  const [savingDevice, setSavingDevice] = useState(false);

  const loadNotifications = useCallback(async (targetPage = page) => {
    setLoading(true);
    try {
      const [listRes, countRes] = await Promise.all([
        getMyNotifications({
          page: targetPage,
          size: 15,
          type: typeFilter || undefined,
          unreadOnly,
        }),
        getUnreadNotificationCount(),
      ]);
      const pageData = listRes.data || {};
      setNotifications(Array.isArray(pageData.content) ? pageData.content : []);
      setTotalPages(pageData.totalPages || 0);
      setTotalElements(pageData.totalElements || 0);
      setPage(pageData.number ?? targetPage);
      setUnreadCount(countRes.data?.unreadCount ?? 0);
    } catch (err) {
      console.error("Failed to load notifications", err);
      toast.error("Unable to load notifications.");
    } finally {
      setLoading(false);
    }
  }, [page, typeFilter, unreadOnly, toast]);

  const loadPreferences = useCallback(async () => {
    setLoadingPrefs(true);
    try {
      const [prefRes, devRes] = await Promise.allSettled([
        getNotificationPreferences(),
        getMyDeviceTokens(),
      ]);
      if (prefRes.status === "fulfilled" && prefRes.value?.data) {
        setPrefs(prefRes.value.data);
      }
      if (devRes.status === "fulfilled" && Array.isArray(devRes.value?.data)) {
        setDevices(devRes.value.data);
      }
    } catch (err) {
      console.error("Failed to load notification preferences", err);
    } finally {
      setLoadingPrefs(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications(0);
  }, [typeFilter, unreadOnly]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadPreferences();
  }, [loadPreferences]);

  function handleTabChange(tab) {
    setActiveTab(tab);
    setSearchParams(tab === "preferences" ? { tab: "preferences" } : {});
  }

  async function handleMarkRead(id) {
    try {
      await markNotificationAsRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
      window.dispatchEvent(new Event("notifications:updated"));
    } catch {
      toast.error("Could not mark notification as read.");
    }
  }

  async function handleMarkAllRead() {
    try {
      const res = await markAllNotificationsAsRead();
      const count = res.data?.updatedCount ?? 0;
      toast.success(count > 0 ? `Marked ${count} notifications as read.` : "All notifications are already read.");
      await loadNotifications(page);
      window.dispatchEvent(new Event("notifications:updated"));
    } catch {
      toast.error("Could not mark all notifications as read.");
    }
  }

  async function handleSavePreferences(e) {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      const res = await updateNotificationPreferences({
        emailEnabled: prefs.emailEnabled,
        smsEnabled: prefs.smsEnabled,
        pushEnabled: prefs.pushEnabled,
      });
      setPrefs(res.data);
      toast.success("Notification channel preferences saved.");
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to update notification preferences.");
    } finally {
      setSavingPrefs(false);
    }
  }

  async function handleRegisterDevice(e) {
    e.preventDefault();
    if (!newDevice.token.trim()) {
      toast.error("Please enter a device or FCM token.");
      return;
    }
    setSavingDevice(true);
    try {
      await registerDeviceToken({
        token: newDevice.token.trim(),
        platform: newDevice.platform,
        deviceName: newDevice.deviceName.trim() || "Web Browser",
      });
      toast.success("Push notification device registered.");
      setNewDevice({ token: "", platform: "WEB", deviceName: "" });
      await loadPreferences();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to register device token.");
    } finally {
      setSavingDevice(false);
    }
  }

  async function handleRemoveDevice(token) {
    try {
      await removeDeviceToken(token);
      toast.success("Device removed.");
      setDevices((prev) => prev.filter((d) => d.token !== token));
    } catch {
      toast.error("Could not remove device token.");
    }
  }

  const formatDateTime = (iso) => {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="admin-page-container">
      {/* Header */}
      <div className="admin-header-row">
        <div>
          <p className="admin-eyebrow">ALERTS &amp; COMMUNICATION PREFERENCES</p>
          <h1 className="admin-title">Notifications Center</h1>
          <p className="admin-subtitle">
            Monitor booking confirmations, maintenance/calibration alerts, sharing approvals, and configure email, SMS, and push channels.
          </p>
        </div>

        <div className="admin-header-actions" style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          {activeTab === "alerts" && unreadCount > 0 && (
            <button type="button" className="btn btn-primary" onClick={handleMarkAllRead}>
              <FiCheckCircle size={15} />
              <span>Mark All Read ({unreadCount})</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => (activeTab === "alerts" ? loadNotifications(page) : loadPreferences())}
          >
            <FiRefreshCw size={15} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="staff-tabs-container">
        <button
          type="button"
          className={`staff-tab-btn ${activeTab === "alerts" ? "active" : ""}`}
          onClick={() => handleTabChange("alerts")}
        >
          <FiBell />
          Alerts &amp; Inbox
          {unreadCount > 0 && <span className="staff-tab-badge">{unreadCount} unread</span>}
        </button>

        <button
          type="button"
          className={`staff-tab-btn ${activeTab === "preferences" ? "active" : ""}`}
          onClick={() => handleTabChange("preferences")}
        >
          <FiSettings />
          Notification Preferences (Email, SMS, Push)
        </button>
      </div>

      {/* Tab 1: Alerts Center */}
      {activeTab === "alerts" && (
        <>
          <div className="admin-filter-bar">
            <div className="admin-filter-group">
              <span className="admin-filter-label">Category:</span>
              <select
                className="admin-select"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
              >
                {NOTIFICATION_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                fontSize: "0.88rem",
                fontWeight: 600,
                color: "#334155",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={unreadOnly}
                onChange={(e) => setUnreadOnly(e.target.checked)}
              />
              Show unread alerts only
            </label>

            <span style={{ marginLeft: "auto", fontSize: "0.85rem", color: "#64748b" }}>
              Showing {notifications.length} of {totalElements} alerts
            </span>
          </div>

          {loading ? (
            <div className="admin-loading-state">
              <FiClock className="spin-icon" style={{ marginRight: "8px" }} />
              Loading notifications...
            </div>
          ) : notifications.length === 0 ? (
            <div className="admin-empty-card">
              <FiBell size={40} style={{ color: "#9ca3af", marginBottom: "12px" }} />
              <h3>No notifications found</h3>
              <p>You are all caught up. New alerts for bookings, maintenance, calibration, and sharing will appear here.</p>
            </div>
          ) : (
            <div className="notif-list">
              {notifications.map((n) => (
                <div key={n.id} className={`notif-item-card ${n.read ? "is-read" : "is-unread"}`}>
                  <div className="notif-item-icon">
                    {n.type?.includes("MAINTENANCE") || n.type?.includes("CALIBRATION") ? (
                      <FiAlertTriangle size={18} color={n.read ? "#64748b" : "#d97706"} />
                    ) : (
                      <FiBell size={18} color={n.read ? "#64748b" : "#2563eb"} />
                    )}
                  </div>

                  <div className="notif-item-body">
                    <div className="notif-item-top">
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        {!n.read && <span className="notif-unread-dot" />}
                        <strong style={{ color: "#0f172a", fontSize: "0.95rem" }}>
                          {n.title || "System Notification"}
                        </strong>
                        {n.type && (
                          <span
                            className="admin-status-pill"
                            style={{ background: "#eff6ff", color: "#1d4ed8", fontSize: "0.7rem" }}
                          >
                            {n.type.replaceAll("_", " ")}
                          </span>
                        )}
                      </div>
                      <span style={{ fontSize: "0.78rem", color: "#64748b" }}>{formatDateTime(n.createdAt)}</span>
                    </div>

                    <p style={{ margin: "6px 0 0", color: "#334155", fontSize: "0.88rem", lineHeight: 1.5 }}>
                      {n.message}
                    </p>
                  </div>

                  {!n.read && (
                    <button
                      type="button"
                      className="btn-action-small"
                      style={{ background: "#eff6ff", color: "#2563eb", border: "1px solid #bfdbfe", whiteSpace: "nowrap" }}
                      onClick={() => handleMarkRead(n.id)}
                    >
                      <FiCheck size={13} /> Mark read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {totalPages > 1 && (
            <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "12px", marginTop: "8px" }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={page <= 0}
                onClick={() => loadNotifications(page - 1)}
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
                onClick={() => loadNotifications(page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}

      {/* Tab 2: Preferences */}
      {activeTab === "preferences" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: "20px" }}>
          <form onSubmit={handleSavePreferences} className="notif-pref-card">
            <h2 style={{ margin: "0 0 6px", fontSize: "1.15rem", color: "#0f172a" }}>Delivery Channels</h2>
            <p style={{ margin: "0 0 18px", fontSize: "0.86rem", color: "#64748b" }}>
              Choose how you receive real-time reminders, approvals, and equipment alerts.
            </p>

            {loadingPrefs ? (
              <p style={{ color: "#64748b" }}>Loading preferences...</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div className="notif-channel-row">
                  <div className="notif-channel-info">
                    <FiBell size={18} color="#2563eb" />
                    <div>
                      <strong>In-App Alerts</strong>
                      <p>Always enabled inside the dashboard navbar and inbox.</p>
                    </div>
                  </div>
                  <span className="admin-status-pill" style={{ background: "#dcfce7", color: "#15803d" }}>
                    Always On
                  </span>
                </div>

                <label className="notif-channel-row" style={{ cursor: "pointer" }}>
                  <div className="notif-channel-info">
                    <FiMail size={18} color="#4f46e5" />
                    <div>
                      <strong>Email Notifications</strong>
                      <p>Booking confirmations, sharing approvals, and maintenance alerts via email.</p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.emailEnabled)}
                    onChange={(e) => setPrefs((p) => ({ ...p, emailEnabled: e.target.checked }))}
                  />
                </label>

                <label className="notif-channel-row" style={{ cursor: "pointer" }}>
                  <div className="notif-channel-info">
                    <FiMessageSquare size={18} color="#0d9488" />
                    <div>
                      <strong>SMS Alerts</strong>
                      <p>Time-sensitive pickup reminders and calibration expiry alerts via SMS.</p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.smsEnabled)}
                    onChange={(e) => setPrefs((p) => ({ ...p, smsEnabled: e.target.checked }))}
                  />
                </label>

                <label className="notif-channel-row" style={{ cursor: "pointer" }}>
                  <div className="notif-channel-info">
                    <FiSmartphone size={18} color="#d97706" />
                    <div>
                      <strong>Push Notifications</strong>
                      <p>Real-time mobile and web push notifications to registered devices.</p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.pushEnabled)}
                    onChange={(e) => setPrefs((p) => ({ ...p, pushEnabled: e.target.checked }))}
                  />
                </label>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "8px" }}>
                  <span style={{ fontSize: "0.78rem", color: "#64748b" }}>
                    {prefs.updatedAt ? `Last updated: ${formatDateTime(prefs.updatedAt)}` : ""}
                  </span>
                  <button type="submit" className="btn btn-primary" disabled={savingPrefs}>
                    {savingPrefs ? "Saving..." : "Save Preferences"}
                  </button>
                </div>
              </div>
            )}
          </form>

          {/* Push Devices Card */}
          <div className="notif-pref-card">
            <h2 style={{ margin: "0 0 6px", fontSize: "1.15rem", color: "#0f172a" }}>Registered Push Devices</h2>
            <p style={{ margin: "0 0 16px", fontSize: "0.86rem", color: "#64748b" }}>
              Manage Firebase FCM device tokens linked to your account for push delivery.
            </p>

            <form onSubmit={handleRegisterDevice} style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "18px" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 120px", gap: "8px" }}>
                <input
                  type="text"
                  className="form-control"
                  placeholder="Device label (e.g. Chrome Laptop)"
                  value={newDevice.deviceName}
                  onChange={(e) => setNewDevice((d) => ({ ...d, deviceName: e.target.value }))}
                />
                <select
                  className="admin-select"
                  value={newDevice.platform}
                  onChange={(e) => setNewDevice((d) => ({ ...d, platform: e.target.value }))}
                >
                  <option value="WEB">WEB</option>
                  <option value="ANDROID">ANDROID</option>
                  <option value="IOS">IOS</option>
                </select>
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                <input
                  type="text"
                  className="form-control"
                  placeholder="Paste FCM / Web Push device token..."
                  value={newDevice.token}
                  onChange={(e) => setNewDevice((d) => ({ ...d, token: e.target.value }))}
                />
                <button type="submit" className="btn btn-primary" disabled={savingDevice} style={{ whiteSpace: "nowrap" }}>
                  <FiPlus size={15} /> Register
                </button>
              </div>
            </form>

            {devices.length === 0 ? (
              <div style={{ padding: "16px", background: "#f8fafc", borderRadius: "8px", border: "1px dashed #cbd5e1", color: "#64748b", fontSize: "0.85rem", textAlign: "center" }}>
                No push devices registered yet.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {devices.map((d) => (
                  <div
                    key={d.id || d.token}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "10px 12px",
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      borderRadius: "8px",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: "0.88rem", color: "#0f172a" }}>
                        {d.deviceName || "Device"} ({d.platform || "WEB"})
                      </strong>
                      <div style={{ fontSize: "0.75rem", color: "#64748b", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "240px" }}>
                        {d.token}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-action-small"
                      style={{ background: "#fee2e2", color: "#b91c1c" }}
                      onClick={() => handleRemoveDevice(d.token)}
                      title="Remove device"
                    >
                      <FiTrash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
