import AppError from "../auth/appError.js";
import { isValidObjectIdParam } from "../workspaces/workspace.validation.js";
import {
  parseBacklogReorder,
  parseCreateTask,
  parseTaskAssigneeUpdate,
  parseTaskDetailsUpdate,
  parseTaskListQuery,
  parseTaskStatusUpdate,
} from "./task.validation.js";

const validateId = (value, label) => {
  if (!isValidObjectIdParam(value)) {
    throw new AppError(400, `${label} is invalid`);
  }
};

export const validateProjectId = (req, res, next) => {
  validateId(req.params.projectId, "Project ID");
  next();
};

export const validateTaskId = (req, res, next) => {
  validateId(req.params.taskId, "Task ID");
  next();
};

export const validateCreateTask = (req, res, next) => {
  req.validatedTaskBody = parseCreateTask(req.body);
  next();
};

export const validateTaskDetailsUpdate = (req, res, next) => {
  req.validatedTaskBody = parseTaskDetailsUpdate(req.body);
  next();
};

export const validateTaskStatusUpdate = (req, res, next) => {
  req.validatedTaskBody = parseTaskStatusUpdate(req.body);
  next();
};

export const validateTaskAssigneeUpdate = (req, res, next) => {
  req.validatedTaskBody = parseTaskAssigneeUpdate(req.body);
  next();
};

export const validateTaskListQuery = (req, res, next) => {
  req.taskListQuery = parseTaskListQuery(req.query);
  next();
};

export const validateBacklogReorder = (req, res, next) => {
  req.validatedBacklogReorder = parseBacklogReorder(req.body);
  next();
};
