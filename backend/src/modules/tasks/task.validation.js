import AppError from "../auth/appError.js";
import {
  isValidObjectIdParam,
  parseMemberPagination,
} from "../workspaces/workspace.validation.js";
import {
  STORY_POINTS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_TYPES,
} from "./task.model.js";

const TITLE_MAX_LENGTH = 200;
const DESCRIPTION_MAX_LENGTH = 10000;
const ACCEPTANCE_CRITERIA_MAX_LENGTH = 5000;
const SEARCH_MAX_LENGTH = 100;
const REORDER_MAX_TASKS = 100;

const requireObject = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError(400, "A JSON object is required");
  }
  return value;
};

const parseText = (value, label, maxLength, { required = false } = {}) => {
  if (value === undefined && !required) {
    return "";
  }
  if (typeof value !== "string") {
    throw new AppError(400, `${label} must be a string`);
  }
  const text = value.trim();
  if ((required && !text) || text.length > maxLength) {
    throw new AppError(
      400,
      required
        ? `${label} must contain 1-${maxLength} characters`
        : `${label} must not exceed ${maxLength} characters`,
    );
  }
  return text;
};

const parseEnum = (value, allowedValues, label, fallback) => {
  const candidate = value === undefined ? fallback : value;
  if (!allowedValues.includes(candidate)) {
    throw new AppError(400, `${label} is invalid`);
  }
  return candidate;
};

const parseQueryEnum = (value, allowedValues, label) => {
  if (typeof value !== "string") {
    throw new AppError(400, `${label} is invalid`);
  }
  return parseEnum(value.toUpperCase(), allowedValues, label);
};

const parseStoryPoints = (value) => {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (!STORY_POINTS.includes(value)) {
    throw new AppError(400, "Story points must be one of 1, 2, 3, 5, 8 or 13");
  }
  return value;
};

const parseAssigneeId = (value) => {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (!isValidObjectIdParam(value)) {
    throw new AppError(400, "Assignee ID is invalid");
  }
  return value;
};

const parseDueDate = (value) => {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)) ||
    new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) !== value
  ) {
    throw new AppError(400, "Due date must be a valid YYYY-MM-DD date");
  }
  return new Date(`${value}T00:00:00.000Z`);
};

const parseTaskDetails = (input) => {
  const details = {};
  if (Object.hasOwn(input, "title")) {
    details.title = parseText(input.title, "Title", TITLE_MAX_LENGTH, {
      required: true,
    });
  }
  if (Object.hasOwn(input, "description")) {
    details.description = parseText(
      input.description,
      "Description",
      DESCRIPTION_MAX_LENGTH,
    );
  }
  if (Object.hasOwn(input, "type")) {
    details.type = parseEnum(input.type, TASK_TYPES, "Task type");
  }
  if (Object.hasOwn(input, "priority")) {
    details.priority = parseEnum(input.priority, TASK_PRIORITIES, "Priority");
  }
  if (Object.hasOwn(input, "status")) {
    details.status = parseEnum(input.status, TASK_STATUSES, "Status");
  }
  if (Object.hasOwn(input, "storyPoints")) {
    details.storyPoints = parseStoryPoints(input.storyPoints);
  }
  if (Object.hasOwn(input, "assigneeId")) {
    details.assigneeId = parseAssigneeId(input.assigneeId);
  }
  if (Object.hasOwn(input, "dueDate")) {
    details.dueDate = parseDueDate(input.dueDate);
  }
  if (Object.hasOwn(input, "acceptanceCriteria")) {
    details.acceptanceCriteria = parseText(
      input.acceptanceCriteria,
      "Acceptance criteria",
      ACCEPTANCE_CRITERIA_MAX_LENGTH,
    );
  }
  return details;
};

export const parseCreateTask = (body) => {
  const input = requireObject(body);
  if (input.sprintId !== undefined && input.sprintId !== null) {
    throw new AppError(400, "Tasks must be created in the product backlog");
  }
  return {
    title: parseText(input.title, "Title", TITLE_MAX_LENGTH, {
      required: true,
    }),
    type: parseEnum(input.type, TASK_TYPES, "Task type", "TASK"),
    priority: parseEnum(input.priority, TASK_PRIORITIES, "Priority", "MEDIUM"),
    status: parseEnum(input.status, TASK_STATUSES, "Status", "TODO"),
    storyPoints: parseStoryPoints(input.storyPoints),
    assigneeId: parseAssigneeId(input.assigneeId),
    description: parseText(
      input.description,
      "Description",
      DESCRIPTION_MAX_LENGTH,
    ),
    dueDate: parseDueDate(input.dueDate),
    acceptanceCriteria: parseText(
      input.acceptanceCriteria,
      "Acceptance criteria",
      ACCEPTANCE_CRITERIA_MAX_LENGTH,
    ),
  };
};

export const parseTaskDetailsUpdate = (body) => {
  const details = parseTaskDetails(requireObject(body));
  if (Object.keys(details).length === 0) {
    throw new AppError(400, "Provide at least one supported task detail");
  }
  return details;
};

export const parseTaskStatusUpdate = (body) => {
  const input = requireObject(body);
  return { status: parseEnum(input.status, TASK_STATUSES, "Status") };
};

export const parseTaskAssigneeUpdate = (body) => {
  const input = requireObject(body);
  if (!Object.hasOwn(input, "assigneeId")) {
    throw new AppError(400, "Provide assigneeId; use null to unassign");
  }
  return { assigneeId: parseAssigneeId(input.assigneeId) };
};

export const parseTaskListQuery = (query) => {
  const pagination = parseMemberPagination(query);
  const filters = {};
  if (query.status !== undefined) {
    filters.status = parseQueryEnum(query.status, TASK_STATUSES, "Status filter");
  }
  if (query.priority !== undefined) {
    filters.priority = parseQueryEnum(
      query.priority,
      TASK_PRIORITIES,
      "Priority filter",
    );
  }
  if (query.type !== undefined) {
    filters.type = parseQueryEnum(query.type, TASK_TYPES, "Type filter");
  }
  if (query.assigneeId !== undefined) {
    filters.assigneeId =
      query.assigneeId === "unassigned"
        ? null
        : parseAssigneeId(query.assigneeId);
    if (filters.assigneeId === null && query.assigneeId !== "unassigned") {
      throw new AppError(400, "Assignee filter must be a valid ID or unassigned");
    }
  }
  if (query.q !== undefined) {
    if (
      typeof query.q !== "string" ||
      query.q.trim().length > SEARCH_MAX_LENGTH
    ) {
      throw new AppError(400, "Search text must be at most 100 characters");
    }
    filters.q = query.q.trim();
  }
  return { ...pagination, filters };
};

export const parseBacklogReorder = (body) => {
  const input = requireObject(body);
  const { taskIds } = input;
  if (
    !Array.isArray(taskIds) ||
    taskIds.length === 0 ||
    taskIds.length > REORDER_MAX_TASKS ||
    taskIds.some((id) => !isValidObjectIdParam(id)) ||
    new Set(taskIds.map((id) => id.toLowerCase())).size !== taskIds.length
  ) {
    throw new AppError(
      400,
      `taskIds must contain 1-${REORDER_MAX_TASKS} unique task IDs`,
    );
  }
  const beforeTaskId =
    input.beforeTaskId === undefined ? null : input.beforeTaskId;
  if (
    beforeTaskId !== null &&
    (!isValidObjectIdParam(beforeTaskId) ||
      taskIds.some((id) => id.toLowerCase() === beforeTaskId.toLowerCase()))
  ) {
    throw new AppError(400, "beforeTaskId must be a different valid task ID or null");
  }
  return {
    taskIds: taskIds.map((id) => id.toLowerCase()),
    beforeTaskId: beforeTaskId?.toLowerCase() ?? null,
  };
};
