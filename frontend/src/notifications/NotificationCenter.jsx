import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  getNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
} from "./notificationApi.js";

const POLL_INTERVAL_MS = 45_000;

const formatDate = (value) =>
  new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));

function NotificationCenter({ accessToken }) {
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [isOpen, setIsOpen] = useState(false);
  const [loadedForOpen, setLoadedForOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const isLoading = isOpen && !loadedForOpen;

  const refreshUnreadCount = useCallback(async () => {
    const data = await getUnreadNotificationCount(accessToken);
    setUnreadCount(data.unreadCount);
  }, [accessToken]);

  useEffect(() => {
    let active = true;
    let timeoutId;
    let polling = false;

    const poll = async () => {
      if (!active || polling) {
        return;
      }
      polling = true;
      try {
        const data = await getUnreadNotificationCount(accessToken);
        if (active) {
          setUnreadCount(data.unreadCount);
          if (isOpen) {
            const listData = await getNotifications(accessToken, {
              page: 1,
              limit: 10,
            });
            if (active) {
              setNotifications(listData.notifications);
              setPagination(listData.pagination);
              setLoadedForOpen(true);
            }
          }
          setError("");
        }
      } catch (requestError) {
        if (active) {
          setError(requestError.message);
          if (isOpen) {
            setLoadedForOpen(true);
          }
        }
      } finally {
        polling = false;
        if (active) {
          timeoutId = window.setTimeout(poll, POLL_INTERVAL_MS);
        }
      }
    };

    void poll();
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
    };
  }, [accessToken, isOpen]);

  const handleMarkRead = async (notificationId) => {
    setError("");
    setIsSaving(true);
    try {
      const { notification } = await markNotificationRead(
        accessToken,
        notificationId,
      );
      setNotifications((current) =>
        current.map((item) =>
          item.id === notification.id ? notification : item,
        ),
      );
      await refreshUnreadCount();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleMarkAllRead = async () => {
    setError("");
    setIsSaving(true);
    try {
      await markAllNotificationsRead(accessToken);
      setNotifications((current) =>
        current.map((item) => ({
          ...item,
          isRead: true,
          readAt: item.readAt ?? new Date().toISOString(),
        })),
      );
      setUnreadCount(0);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="notification-center">
      <button
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className="notification-trigger"
        onClick={() => {
          setIsOpen((open) => !open);
          setLoadedForOpen(false);
        }}
        type="button"
      >
        <span aria-hidden="true" className="notification-bell" />
        <span className="sr-only">Notifications</span>
        {unreadCount > 0 && (
          <span aria-label={`${unreadCount} unread notifications`} className="notification-count">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>
      {isOpen && (
        <section
          aria-label="Notifications"
          className="notification-popover"
          role="dialog"
        >
          <div className="notification-popover-heading">
            <div>
              <p className="eyebrow">IN-APP UPDATES</p>
              <h2>Notifications</h2>
            </div>
            <button
              aria-label="Close notifications"
              className="notification-close"
              onClick={() => setIsOpen(false)}
              type="button"
            >
              ×
            </button>
          </div>
          {unreadCount > 0 && (
            <button
              className="notification-mark-all"
              disabled={isSaving}
              onClick={handleMarkAllRead}
              type="button"
            >
              Mark all as read
            </button>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          {isLoading ? (
            <p className="workspace-panel-copy">Loading notifications…</p>
          ) : notifications.length === 0 ? (
            <div className="notification-empty">
              <strong>You're all caught up</strong>
              <span>No notifications yet.</span>
            </div>
          ) : (
            <ul className="notification-list">
              {notifications.map((notification) => {
                const destination = notification.projectId
                  ? `/app/projects/${notification.projectId}`
                  : notification.type === "WORKSPACE_JOIN_REQUEST"
                    ? `/app/workspaces/${notification.workspaceId}?tab=requests`
                    : null;
                const content = (
                  <>
                    <span className="notification-item-heading">
                      <strong>{notification.title}</strong>
                      {!notification.isRead && (
                        <span className="notification-unread-dot" />
                      )}
                    </span>
                    <span>{notification.message}</span>
                    <time dateTime={notification.createdAt}>
                      {formatDate(notification.createdAt)}
                    </time>
                  </>
                );
                return (
                  <li
                    className={notification.isRead ? "is-read" : "is-unread"}
                    key={notification.id}
                  >
                    {destination ? (
                      <Link
                        className="notification-item"
                        onClick={() => setIsOpen(false)}
                        to={destination}
                      >
                        {content}
                      </Link>
                    ) : (
                      <div className="notification-item">{content}</div>
                    )}
                    {!notification.isRead && (
                      <button
                        className="notification-mark-read"
                        disabled={isSaving}
                        onClick={() => handleMarkRead(notification.id)}
                        type="button"
                      >
                        Mark read
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {pagination?.total > notifications.length && (
            <p className="notification-list-footer">
              Showing {notifications.length} of {pagination.total}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

export default NotificationCenter;
