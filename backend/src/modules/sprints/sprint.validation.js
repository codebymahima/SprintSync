import AppError from "../auth/appError.js";
import {
  isValidObjectIdParam,
  parseMemberPagination,
} from "../workspaces/workspace.validation.js";
import { SPRINT_STATUSES } from "./sprint.model.js";

const NAME_MAX_LENGTH = 100;
const GOAL_MAX_LENGTH = 2000;
const MAX_TASK_IDS = 100;

const requireObject = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError(400, "A JSON object is required");
  }
  return value;
};

const parseName = (value) => {
  if (typeof value !== "string") {
    throw new AppError(400, "Sprint name must be a string");
  }
  const name = value.trim();
  if (!name || name.length > NAME_MAX_LENGTH) {
    throw new AppError(400, `Sprint name must contain 1-${NAME_MAX_LENGTH} characters`);
  }
  return name;
};

const parseGoal = (value = "") => {
  if (typeof value !== "string" || value.trim().length > GOAL_MAX_LENGTH) {
    throw new AppError(400, `Sprint goal must not exceed ${GOAL_MAX_LENGTH} characters`);
  }
  return value.trim();
};

const parseDate = (value, label) => {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)) ||
    new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) !== value
  ) {
    throw new AppError(400, `${label} must be a valid YYYY-MM-DD date`);
  }
  return new Date(`${value}T00:00:00.000Z`);
};

const validateDateRange = (startDate, endDate) => {
  if (startDate && endDate && endDate <= startDate) {
    throw new AppError(400, "Sprint end date must be later than its start date");
  }
};

export const parseCreateSprint = (body) => {
  const input = requireObject(body);
  const startDate = parseDate(input.startDate, "Start date");
  const endDate = parseDate(input.endDate, "End date");
  validateDateRange(startDate, endDate);
  return {
    name: parseName(input.name),
    goal: parseGoal(input.goal),
    startDate,
    endDate,
  };
};

export const parseSprintUpdate = (body) => {
  const input = requireObject(body);
  const update = {};
  if (Object.hasOwn(input, "name")) {
    update.name = parseName(input.name);
  }
  if (Object.hasOwn(input, "goal")) {
    update.goal = parseGoal(input.goal);
  }
  if (Object.hasOwn(input, "startDate")) {
    update.startDate = parseDate(input.startDate, "Start date");
  }
  if (Object.hasOwn(input, "endDate")) {
    update.endDate = parseDate(input.endDate, "End date");
  }
  validateDateRange(update.startDate, update.endDate);
  if (Object.keys(update).length === 0) {
    throw new AppError(400, "Provide at least one supported planned sprint field");
  }
  return update;
};

export const parseSprintListQuery = (query) => {
  const pagination = parseMemberPagination(query);
  let status;
  if (query.status !== undefined) {
    if (typeof query.status !== "string") {
      throw new AppError(400, "Sprint status filter is invalid");
    }
    status = query.status.toUpperCase();
    if (!SPRINT_STATUSES.includes(status)) {
      throw new AppError(400, "Sprint status filter is invalid");
    }
  }
  return { ...pagination, status };
};

export const parseTaskIds = (body) => {
  const input = requireObject(body);
  const { taskIds } = input;
  if (
    !Array.isArray(taskIds) ||
    taskIds.length === 0 ||
    taskIds.length > MAX_TASK_IDS ||
    taskIds.some((id) => !isValidObjectIdParam(id)) ||
    new Set(taskIds.map((id) => id.toLowerCase())).size !== taskIds.length
  ) {
    throw new AppError(
      400,
      `taskIds must contain 1-${MAX_TASK_IDS} unique task IDs`,
    );
  }
  return { taskIds: taskIds.map((id) => id.toLowerCase()) };
};

export const parseMoveSprintTasks = (body) => {
  const input = requireObject(body);
  const { taskIds } = parseTaskIds(input);
  if (!isValidObjectIdParam(input.sourceSprintId)) {
    throw new AppError(400, "Source sprint ID is invalid");
  }
  return {
    taskIds,
    sourceSprintId: input.sourceSprintId.toLowerCase(),
  };
};

export const isValidSprintId = isValidObjectIdParam;
