import { Router } from "express";
import authenticate from "../auth/auth.middleware.js";
import { getProjectActivities } from "./activityLog.controller.js";
import {
  validateActivityListQuery,
  validateProjectId,
} from "./activityLog.middleware.js";

const router = Router();

router.use(authenticate);
router.get(
  "/projects/:projectId/activities",
  validateProjectId,
  validateActivityListQuery,
  getProjectActivities,
);

export default router;
