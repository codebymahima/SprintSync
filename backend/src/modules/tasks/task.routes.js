import { Router } from "express";
import authenticate from "../auth/auth.middleware.js";
import {
  getProjectTasks,
  getTaskDetails,
  patchBacklogOrder,
  patchTaskAssignee,
  patchTaskDetails,
  patchTaskStatus,
  postTask,
} from "./task.controller.js";
import {
  validateBacklogReorder,
  validateCreateTask,
  validateProjectId,
  validateTaskAssigneeUpdate,
  validateTaskDetailsUpdate,
  validateTaskId,
  validateTaskListQuery,
  validateTaskStatusUpdate,
} from "./task.middleware.js";

const router = Router();

router.use(authenticate);
router.post(
  "/projects/:projectId/tasks",
  validateProjectId,
  validateCreateTask,
  postTask,
);
router.get(
  "/projects/:projectId/tasks",
  validateProjectId,
  validateTaskListQuery,
  getProjectTasks,
);
router.patch(
  "/projects/:projectId/backlog/reorder",
  validateProjectId,
  validateBacklogReorder,
  patchBacklogOrder,
);
router.get("/tasks/:taskId", validateTaskId, getTaskDetails);
router.patch(
  "/tasks/:taskId",
  validateTaskId,
  validateTaskDetailsUpdate,
  patchTaskDetails,
);
router.patch(
  "/tasks/:taskId/status",
  validateTaskId,
  validateTaskStatusUpdate,
  patchTaskStatus,
);
router.patch(
  "/tasks/:taskId/assignee",
  validateTaskId,
  validateTaskAssigneeUpdate,
  patchTaskAssignee,
);

export default router;
