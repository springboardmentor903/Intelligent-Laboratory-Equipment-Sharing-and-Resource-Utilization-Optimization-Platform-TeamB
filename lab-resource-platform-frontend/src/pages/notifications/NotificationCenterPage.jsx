
import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  FiBell,
  FiSettings,
  FiCalendar,
  FiCheck,
  FiCheckCircle,
  FiClock,
  FiFilter,
  FiRefreshCw,
  FiTool,
  FiUsers,
  FiFileText,
  FiAlertTriangle,
  FiInbox,
} from "react-icons/fi";

import notificationService from "../../services/notificationService";
import "./NotificationCenterPage.css";

const PAGE_SIZE = 10;

const TYPE_OPTIONS = [
  "BOOKING_CONFIRMED",
  "BOOKING_REJECTED",
  "BOOKING_CANCELLED",
  "BOOKING_REMINDER",
  "WAITLIST_OFFER",
  "WORK_ORDER_CREATED",
  "CALIBRATION_EXPIRED",
  "EQUIPMENT_IDLE",
  "SHARING_REQUEST_SUBMITTED",
  "SHARING_REQUEST_FORWARDED",
  "SHARING_REQUEST_REJECTED",
  "SHARING_REQUEST_APPROVED",
  "SHARING_REQUEST_WITHDRAWN",
  "AGREEMENT_REVOKED",
  "GRANT_REVOKED",
];

const getItems = (response) => {
  if (Array.isArray(response)) return response;
  return response?.content || response?.data?.content || response?.items || [];
};

const getTotalPages = (response) =>
  response?.totalPages ?? response?.data?.totalPages ?? 1;

const getNotificationIcon = (notification) => {
  const type = notification?.type || "";
  const referenceType = notification?.referenceType || "";

  if (type.startsWith("BOOKING_")) return <FiCalendar />;
  if (type === "WAITLIST_OFFER") return <FiClock />;

  if (
    referenceType === "WORK_ORDER" ||
    referenceType === "CALIBRATION"
  ) {
    return <FiTool />;
  }

  if (referenceType === "EQUIPMENT") return <FiAlertTriangle/>;

  if (type.startsWith("SHARING_REQUEST_")) return <FiUsers/>;

  if (
    referenceType === "SHARING_AGREEMENT" ||
    referenceType === "ACCESS_GRANT"
  ) {
    return <FiFileText />;
  }

  return <FiBell />;
};

const getNotificationRoute = (notification) => {
  const type = notification?.type || "";
  const referenceType = notification?.referenceType || "";
  const referenceId = notification?.referenceId;

  if (referenceType === "BOOKING") {
    return referenceId
      ? `/dashboard/book/${referenceId}`
      : "/dashboard/student/bookings";
  }

  if (type === "WAITLIST_OFFER") {
    return "/dashboard/student/bookings";
  }

  if (referenceType === "WORK_ORDER") {
    // No dedicated work-order detail route is currently registered.
    return "/dashboard/technician";
  }

  if (referenceType === "CALIBRATION" || referenceType === "EQUIPMENT") {
    // Use the equipment listing until a dedicated detail route is available.
    return "/dashboard/student/equipments";
  }

  if (referenceType === "ACCESS_REQUEST") {
    return "/dashboard/sharing/discovery";
  }

  if (
    referenceType === "SHARING_AGREEMENT" ||
    referenceType === "ACCESS_GRANT"
  ) {
    return "/dashboard/sharing/agreements";
  }

  return "/dashboard";
};

const isWarningNotification = (notification) => {
  const type = (notification?.type || "").toUpperCase();
  const message = `${notification?.title || ""} ${
    notification?.message || ""
  }`.toLowerCase();

  if (type === "CALIBRATION_EXPIRED") return true;

  if (
    type === "WAITLIST_OFFER" &&
    (message.includes("expir") || message.includes("expires"))
  ) {
    return true;
  }

  if (
    type === "BOOKING_CANCELLED" &&
    message.includes("maintenance")
  ) {
    return true;
  }

  return false;
};

const formatDate = (value) => {
  if (!value) return "Date unavailable";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export default function NotificationCenterPage() {
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [type, setType] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [markingAll, setMarkingAll] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await notificationService.getNotifications({
        page,
        size: PAGE_SIZE,
        type: type || undefined,
        unreadOnly,
      });

      setNotifications(getItems(response));
      setTotalPages(Math.max(1, getTotalPages(response)));
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          "Unable to load notifications. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, [page, type, unreadOnly]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (notification) => {
    if (notification.read) {
      navigate(getNotificationRoute(notification));
      return;
    }

    try {
      await notificationService.markAsRead(notification.id);

      setNotifications((current) =>
        current.map((item) =>
          item.id === notification.id ? { ...item, read: true } : item
        )
      );

      navigate(getNotificationRoute(notification));
    } catch {
      setError("Could not mark this notification as read.");
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    setError("");

    try {
      await notificationService.markAllAsRead();
      await loadNotifications();
    } catch {
      setError("Unable to mark all notifications as read.");
    } finally {
      setMarkingAll(false);
    }
  };

  const handleFilterChange = (callback, value) => {
    setPage(0);
    callback(value);
  };

  return (
    <main className="notification-center-page">
      <div className="notification-center-heading">
        <div>
          <h1>Notification Center</h1>
          <p>View and manage all your notifications.</p>
        </div>

        <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
          <Link
            to="/dashboard/notifications/preferences"
            className="notification-preferences-link"
          >
            <FiSettings /> Preferences
          </Link>

          <button
            className="notification-refresh-button"
            onClick={loadNotifications}
            disabled={loading}
          >
            <FiRefreshCw />
            Refresh
          </button>
        </div>
      </div>

      <section className="notification-toolbar">
        <div className="notification-filter-group">
          <FiFilter />

          <select
            value={type}
            onChange={(event) =>
              handleFilterChange(setType, event.target.value)
            }
            aria-label="Filter by notification type"
          >
            <option value="">All notification types</option>
            {TYPE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option.replaceAll("_", " ")}
              </option>
            ))}
          </select>

          <label className="notification-unread-filter">
            <input
              type="checkbox"
              checked={unreadOnly}
              onChange={(event) =>
                handleFilterChange(setUnreadOnly, event.target.checked)
              }
            />
            Unread only
          </label>
        </div>

        <button
          className="notification-mark-all-button"
          onClick={handleMarkAllRead}
          disabled={
            markingAll ||
            notifications.length === 0 ||
            notifications.every((item) => item.read)
          }
        >
          <FiCheckCircle />
          {markingAll ? "Updating..." : "Mark All as Read"}
        </button>
      </section>

      {error && (
        <div className="notification-error" role="alert">
          {error}
        </div>
      )}

      <section className="notification-list">
        {loading ? (
          <div className="notification-state">
            <FiRefreshCw className="notification-loading-icon" />
            Loading notifications...
          </div>
        ) : notifications.length === 0 ? (
          <div className="notification-state">
            <FiInbox />
            <h3>No notifications found</h3>
            <p>There are no notifications matching your filters.</p>
          </div>
        ) : (
          notifications.map((notification) => {
            const warning = isWarningNotification(notification);

            return (
              <article
                key={notification.id}
                className={`notification-card ${
                  notification.read ? "is-read" : "is-unread"
                } ${warning ? "is-warning" : ""}`}
              >
                <div className="notification-card-icon">
                  {warning ? (
                    <FiAlertTriangle />
                  ) : (
                    getNotificationIcon(notification)
                  )}
                </div>

                <div className="notification-card-content">
                  <div className="notification-card-title-row">
                    <h3>{notification.title}</h3>

                    {warning && (
                      <span className="notification-warning-label">
                        Attention
                      </span>
                    )}

                    {!notification.read && (
                      <span className="notification-unread-label">
                        Unread
                      </span>
                    )}
                  </div>

                  <p>{notification.message}</p>

                  <div className="notification-card-meta">
                    <span>
                      {notification.type?.replaceAll("_", " ") || "GENERAL"}
                    </span>

                    <span>
                      <FiClock />
                      {formatDate(notification.createdAt)}
                    </span>
                  </div>
                </div>

                <button
                  className="notification-open-button"
                  onClick={() => handleMarkRead(notification)}
                  title={
                    notification.read
                      ? "Open notification"
                      : "Mark as read and open"
                  }
                >
                  {notification.read ? (
                    "Open"
                  ) : (
                    <>
                      <FiCheck />
                      Mark read
                    </>
                  )}
                </button>
              </article>
            );
          })
        )}
      </section>

      <div className="notification-pagination">
        <button
          onClick={() => setPage((current) => Math.max(0, current - 1))}
          disabled={page === 0 || loading}
        >
          Previous
        </button>

        <span>
          Page {page + 1} of {totalPages}
        </span>

        <button
          onClick={() =>
            setPage((current) => Math.min(totalPages - 1, current + 1))
          }
          disabled={page >= totalPages - 1 || loading}
        >
          Next
        </button>
      </div>
    </main>
  );
}
