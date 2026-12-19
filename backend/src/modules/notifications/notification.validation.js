import AppError from "../auth/appError.js";
import {
  isValidObjectIdParam,
  parseMemberPagination,
} from "../workspaces/workspace.validation.js";

export const parseNotificationListQuery = (query) => {
  const pagination = parseMemberPagination(query);
  let isRead;
  if (query.isRead !== undefined) {
    if (query.isRead !== "true" && query.isRead !== "false") {
      throw new AppError(400, "isRead must be true or false");
    }
    isRead = query.isRead === "true";
  }
  return { ...pagination, isRead };
};

export const validateNotificationId = (notificationId) => {
  if (!isValidObjectIdParam(notificationId)) {
    throw new AppError(400, "Notification ID is invalid");
  }
};
