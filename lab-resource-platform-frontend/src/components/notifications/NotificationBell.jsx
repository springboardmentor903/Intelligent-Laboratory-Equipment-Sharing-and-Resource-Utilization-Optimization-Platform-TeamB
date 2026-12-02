
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  FiBell,
  FiCalendar,
  FiTool,
  FiShare2,
  FiFileText,
  FiPackage,
  FiClock,
} from "react-icons/fi";

import notificationService from "../../services/notificationService";
import { useToast } from "../../context/ToastContext";
import { useAuth } from "../../context/AuthContext";

import "./NotificationBell.css";

const notificationIcons = {
  BOOKING: FiCalendar,
  WAITLIST: FiClock,
  MAINTENANCE: FiTool,
  CALIBRATION: FiTool,
  IDLE_EQUIPMENT: FiPackage,
  SHARING_REQUEST: FiShare2,
  AGREEMENT: FiFileText,
};

function formatTime(dateValue) {
  if (!dateValue) return "";

  const date = new Date(dateValue);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const dropdownRef = useRef(null);
  const navigate = useNavigate();
  const toast = useToast();

  const { user } = useAuth();
  const userId = user?.id;

  const loadUnreadCount = async () => {
    try {
      const count = await notificationService.getUnreadCount();
      setUnreadCount(Number(count) || 0);
    } catch (error) {
      console.error("Unable to load unread notification count:", error);
    }
  };

  const loadLatestNotifications = async () => {
    setLoading(true);

    try {
      const response = await notificationService.getNotifications({
        page: 0,
        size: 5,
      });

      const items = Array.isArray(response)
        ? response
        : response?.content || response?.data?.content || [];

      setNotifications(items.slice(0, 5));
    } catch (error) {
      console.error("Unable to load notifications:", error);
      toast.error("Unable to load notifications.");
    } finally {
      setLoading(false);
    }
  };

  // WebSocket real-time updates with automatic reconnection
  // and 60-second polling fallback.
  useEffect(() => {
    if (!userId) {
      setUnreadCount(0);
      setNotifications([]);
      return undefined;
    }

    let active = true;
    let socket = null;
    let reconnectTimer = null;
    let connectTimer = null;
    let pollingTimer = null;
    let reconnectDelay = 3000;

    const refreshCount = async () => {
      try {
        const count = await notificationService.getUnreadCount();

        if (active) {
          setUnreadCount(Number(count) || 0);
        }
      } catch (error) {
        console.error("Unable to refresh notification count:", error);
      }
    };

    const connect = () => {
      if (!active) return;

      const wsUrl =
        import.meta.env.VITE_WS_BASE_URL ||
        "ws://localhost:8080/ws/utilization";

      try {
        socket = new WebSocket(wsUrl);

        socket.onopen = () => {
          if (!active) {
            socket?.close();
            return;
          }

          console.info("Notification WebSocket connected.");
          reconnectDelay = 3000;
          refreshCount();
        };

        socket.onmessage = (event) => {
          if (!active) return;

          try {
            const data = JSON.parse(event.data);

            if (
              data.type === "UNREAD_NOTIFICATION_COUNT" &&
              String(data.userId) === String(userId)
            ) {
              setUnreadCount(Number(data.unreadCount) || 0);
            }
          } catch (error) {
            console.error("Invalid WebSocket message:", error);
          }
        };

        socket.onerror = () => {
          if (active) {
            console.warn("Notification WebSocket connection error.");
          }
        };

        socket.onclose = () => {
          if (!active) return;

          console.warn("Notification WebSocket disconnected.");

          reconnectTimer = window.setTimeout(() => {
            connect();
          }, reconnectDelay);

          reconnectDelay = Math.min(reconnectDelay * 2, 30000);
        };
      } catch (error) {
        console.error("Unable to create notification WebSocket:", error);

        reconnectTimer = window.setTimeout(connect, reconnectDelay);
        reconnectDelay = Math.min(reconnectDelay * 2, 30000);
      }
    };

    refreshCount();
    connectTimer = window.setTimeout(connect, 0);

    pollingTimer = window.setInterval(() => {
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        refreshCount();
      }
    }, 60000);

    return () => {
      active = false;

      if (connectTimer) {
        window.clearTimeout(connectTimer);
      }

      if (reconnectTimer) {
        window.clearTimeout(reconnectTimer);
      }

      if (pollingTimer) {
        window.clearInterval(pollingTimer);
      }

      if (socket) {
        socket.onclose = null;
        socket.onerror = null;
        if (socket.readyState === WebSocket.OPEN) {
          socket.close();
        }
      }
    };
  }, [userId]);

  useEffect(() => {
    function handleOutsideClick(event) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    }

    function handleEscape(event) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const handleBellClick = async () => {
    const nextOpen = !open;
    setOpen(nextOpen);

    if (nextOpen) {
      await Promise.all([
        loadLatestNotifications(),
        loadUnreadCount(),
      ]);
    }
  };

  const handleNotificationClick = async (notification) => {
    try {
      if (!notification.read) {
        await notificationService.markAsRead(notification.id);

        setNotifications((previous) =>
          previous.map((item) =>
            item.id === notification.id
              ? { ...item, read: true }
              : item
          )
        );

        setUnreadCount((count) => Math.max(0, count - 1));
      }

      setOpen(false);
      navigate("/dashboard/notifications");
    } catch (error) {
      console.error("Unable to mark notification as read:", error);
      toast.error("Unable to update notification.");
    }
  };

  const getIcon = (type) => {
    const Icon = notificationIcons[type] || FiBell;
    return <Icon size={17} />;
  };

  return (
    <div className="notification-bell-wrapper" ref={dropdownRef}>
      <button
        type="button"
        className="notification-bell-button"
        onClick={handleBellClick}
        aria-label={`Notifications, ${unreadCount} unread`}
        aria-expanded={open}
        aria-haspopup="true"
      >
        <FiBell size={21} />

        {unreadCount > 0 && (
          <span className="notification-unread-badge">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="notification-dropdown"
          role="dialog"
          aria-label="Latest notifications"
        >
          <div className="notification-dropdown-header">
            <div>
              <h3>Notifications</h3>
              <span>{unreadCount} unread</span>
            </div>

            <button
              type="button"
              className="notification-refresh-button"
              onClick={() =>
                Promise.all([
                  loadLatestNotifications(),
                  loadUnreadCount(),
                ])
              }
              aria-label="Refresh notifications"
            >
              Refresh
            </button>
          </div>

          <div className="notification-dropdown-list">
            {loading ? (
              <p className="notification-dropdown-message">
                Loading notifications...
              </p>
            ) : notifications.length === 0 ? (
              <p className="notification-dropdown-message">
                You're all caught up. No notifications.
              </p>
            ) : (
              notifications.map((notification) => (
                <button
                  type="button"
                  key={notification.id}
                  className={`notification-dropdown-item ${
                    notification.read ? "is-read" : "is-unread"
                  }`}
                  onClick={() => handleNotificationClick(notification)}
                >
                  <span className="notification-item-icon">
                    {getIcon(notification.type)}
                  </span>

                  <span className="notification-item-content">
                    <strong>{notification.title}</strong>
                    <span>{notification.message}</span>
                    <small>{formatTime(notification.createdAt)}</small>
                  </span>

                  {!notification.read && (
                    <span
                      className="notification-unread-dot"
                      aria-label="Unread"
                    />
                  )}
                </button>
              ))
            )}
          </div>

          <div className="notification-dropdown-footer">
            <Link
              to="/dashboard/notifications"
              onClick={() => setOpen(false)}
            >
              View All Notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

export default NotificationBell;
