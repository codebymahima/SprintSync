import {
  parseNotificationListQuery,
  validateNotificationId,
} from "./notification.validation.js";

export const validateNotificationList = (req, res, next) => {
  req.notificationListQuery = parseNotificationListQuery(req.query);
  next();
};

export const validateNotificationParam = (req, res, next) => {
  validateNotificationId(req.params.notificationId);
  next();
};
