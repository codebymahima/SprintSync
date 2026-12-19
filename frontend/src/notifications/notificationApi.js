import { apiRequest } from "../auth/api.js";

export const getNotifications = (
  accessToken,
  { page = 1, limit = 10, isRead } = {},
) => {
  const query = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (isRead !== undefined) {
    query.set("isRead", String(isRead));
  }
  return apiRequest(`/notifications?${query}`, { accessToken });
};

export const getUnreadNotificationCount = (accessToken) =>
  apiRequest("/notifications/unread-count", { accessToken });

export const markNotificationRead = (accessToken, notificationId) =>
  apiRequest(`/notifications/${notificationId}/read`, {
    method: "PATCH",
    accessToken,
  });

export const markAllNotificationsRead = (accessToken) =>
  apiRequest("/notifications/read-all", {
    method: "PATCH",
    accessToken,
  });
