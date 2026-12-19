import {
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "./notification.service.js";

export const getNotifications = async (req, res) => {
  const data = await listNotifications(
    req.auth.userId,
    req.notificationListQuery,
  );
  res.status(200).json({ success: true, data });
};

export const getUnreadCount = async (req, res) => {
  const data = await getUnreadNotificationCount(req.auth.userId);
  res.status(200).json({ success: true, data });
};

export const patchNotificationRead = async (req, res) => {
  const data = await markNotificationRead(
    req.auth.userId,
    req.params.notificationId,
  );
  res.status(200).json({ success: true, data });
};

export const patchAllNotificationsRead = async (req, res) => {
  const data = await markAllNotificationsRead(req.auth.userId);
  res.status(200).json({ success: true, data });
};
