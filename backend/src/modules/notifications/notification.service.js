import AppError from "../auth/appError.js";
import Notification from "./notification.model.js";

export const createInAppNotification = async ({
  session,
  operationId,
  actorId,
  recipientId,
  workspaceId,
  projectId = null,
  type,
  title,
  message,
  relatedEntityType = null,
  relatedEntityId = null,
}) => {
  if (!session) {
    throw new Error("Notifications must be written in the business transaction");
  }
  if (actorId?.toString() === recipientId?.toString()) {
    return null;
  }
  const dedupeKey = `${operationId}:${recipientId}:${type}`;
  const [notification] = await Notification.create(
    [
      {
        recipientId,
        workspaceId,
        projectId,
        type,
        title,
        message,
        relatedEntityType,
        relatedEntityId,
        isRead: false,
        readAt: null,
        dedupeKey,
      },
    ],
    { session },
  );
  return notification;
};

const serializeNotification = (notification) => ({
  id: notification._id.toString(),
  recipientId: notification.recipientId.toString(),
  workspaceId: notification.workspaceId.toString(),
  projectId: notification.projectId?.toString() ?? null,
  type: notification.type,
  title: notification.title,
  message: notification.message,
  relatedEntityType: notification.relatedEntityType,
  relatedEntityId: notification.relatedEntityId?.toString() ?? null,
  isRead: notification.isRead,
  readAt: notification.readAt,
  createdAt: notification.createdAt,
});

export const listNotifications = async (recipientId, { page, limit, isRead }) => {
  const filter = { recipientId };
  if (isRead !== undefined) {
    filter.isRead = isRead;
  }
  const [notifications, total] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Notification.countDocuments(filter),
  ]);
  return {
    notifications: notifications.map(serializeNotification),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getUnreadNotificationCount = async (recipientId) => ({
  unreadCount: await Notification.countDocuments({
    recipientId,
    isRead: false,
  }),
});

export const markNotificationRead = async (recipientId, notificationId) => {
  const notification = await Notification.findOne({
    _id: notificationId,
    recipientId,
  }).select("_id isRead readAt");
  if (!notification) {
    throw new AppError(404, "Notification not found");
  }
  if (!notification.isRead) {
    await Notification.updateOne(
      { _id: notification._id, recipientId, isRead: false },
      { $set: { isRead: true, readAt: new Date() } },
    );
  }
  const updatedNotification = await Notification.findOne({
    _id: notification._id,
    recipientId,
  });
  return { notification: serializeNotification(updatedNotification) };
};

export const markAllNotificationsRead = async (recipientId) => {
  const result = await Notification.updateMany(
    { recipientId, isRead: false },
    { $set: { isRead: true, readAt: new Date() } },
  );
  return { modifiedCount: result.modifiedCount };
};
