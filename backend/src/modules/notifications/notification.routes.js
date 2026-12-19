import { Router } from "express";
import authenticate from "../auth/auth.middleware.js";
import {
  getNotifications,
  getUnreadCount,
  patchAllNotificationsRead,
  patchNotificationRead,
} from "./notification.controller.js";
import {
  validateNotificationList,
  validateNotificationParam,
} from "./notification.middleware.js";

const router = Router();

router.use(authenticate);
router.get("/notifications", validateNotificationList, getNotifications);
router.get("/notifications/unread-count", getUnreadCount);
router.patch("/notifications/read-all", patchAllNotificationsRead);
router.patch(
  "/notifications/:notificationId/read",
  validateNotificationParam,
  patchNotificationRead,
);

export default router;
