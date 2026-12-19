import AppError from "../auth/appError.js";
import {
  isValidObjectIdParam,
  parseMemberPagination,
} from "../workspaces/workspace.validation.js";
import {
  isValidSprintId,
  parseCreateSprint,
  parseMoveSprintTasks,
  parseSprintListQuery,
  parseSprintUpdate,
  parseTaskIds,
} from "./sprint.validation.js";

const validateId = (value, label, validator = isValidObjectIdParam) => {
  if (!validator(value)) {
    throw new AppError(400, `${label} is invalid`);
  }
};

export const validateProjectId = (req, res, next) => {
  validateId(req.params.projectId, "Project ID");
  next();
};

export const validateSprintId = (req, res, next) => {
  validateId(req.params.sprintId, "Sprint ID", isValidSprintId);
  next();
};

export const validateTaskId = (req, res, next) => {
  validateId(req.params.taskId, "Task ID");
  req.validatedTaskIds = { taskIds: [req.params.taskId.toLowerCase()] };
  next();
};

export const validateCreateSprint = (req, res, next) => {
  req.validatedSprintBody = parseCreateSprint(req.body);
  next();
};

export const validateSprintUpdate = (req, res, next) => {
  req.validatedSprintBody = parseSprintUpdate(req.body);
  next();
};

export const validateSprintListQuery = (req, res, next) => {
  req.sprintListQuery = parseSprintListQuery(req.query);
  next();
};

export const validateSprintTaskPagination = (req, res, next) => {
  req.sprintTaskPagination = parseMemberPagination(req.query);
  next();
};

export const validateTaskIds = (req, res, next) => {
  req.validatedTaskIds = parseTaskIds(req.body);
  next();
};

export const validateMoveSprintTasks = (req, res, next) => {
  req.validatedSprintMove = parseMoveSprintTasks(req.body);
  next();
};
