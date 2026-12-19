import { Router } from "express";
import authenticate from "../auth/auth.middleware.js";
import {
  deleteSprintTasks,
  getProjectSprints,
  getSprintDetails,
  getSprintTasks,
  patchSprint,
  postCancelSprint,
  postCompleteSprint,
  postMoveSprintTasks,
  postSprint,
  postSprintTasks,
  postStartSprint,
} from "./sprint.controller.js";
import {
  validateCreateSprint,
  validateMoveSprintTasks,
  validateProjectId,
  validateSprintId,
  validateSprintListQuery,
  validateSprintTaskPagination,
  validateSprintUpdate,
  validateTaskId,
  validateTaskIds,
} from "./sprint.middleware.js";

const router = Router();

router.use(authenticate);
router.post(
  "/projects/:projectId/sprints",
  validateProjectId,
  validateCreateSprint,
  postSprint,
);
router.get(
  "/projects/:projectId/sprints",
  validateProjectId,
  validateSprintListQuery,
  getProjectSprints,
);
router.get(
  "/sprints/:sprintId",
  validateSprintId,
  getSprintDetails,
);
router.patch(
  "/sprints/:sprintId",
  validateSprintId,
  validateSprintUpdate,
  patchSprint,
);
router.post("/sprints/:sprintId/start", validateSprintId, postStartSprint);
router.post("/sprints/:sprintId/complete", validateSprintId, postCompleteSprint);
router.post("/sprints/:sprintId/cancel", validateSprintId, postCancelSprint);
router.get(
  "/sprints/:sprintId/tasks",
  validateSprintId,
  validateSprintTaskPagination,
  getSprintTasks,
);
router.post(
  "/sprints/:sprintId/tasks/move",
  validateSprintId,
  validateMoveSprintTasks,
  postMoveSprintTasks,
);
router.post(
  "/sprints/:sprintId/tasks",
  validateSprintId,
  validateTaskIds,
  postSprintTasks,
);
router.delete(
  "/sprints/:sprintId/tasks/:taskId",
  validateSprintId,
  validateTaskId,
  deleteSprintTasks,
);
router.delete(
  "/sprints/:sprintId/tasks",
  validateSprintId,
  validateTaskIds,
  deleteSprintTasks,
);

export default router;
