import AppError from "../auth/appError.js";
import { parseMemberPagination } from "../workspaces/workspace.validation.js";
import { MEETING_STATUSES } from "./meeting.model.js";

const TITLE_MAX_LENGTH = 200;
const DESCRIPTION_MAX_LENGTH = 5000;
const UPDATE_MAX_LENGTH = 5000;

const requireObject = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError(400, "A JSON object is required");
  }
  return value;
};

const parseTitle = (value) => {
  const title = typeof value === "string" ? value.trim() : "";
  if (!title || title.length > TITLE_MAX_LENGTH) {
    throw new AppError(
      400,
      `Meeting title must contain 1-${TITLE_MAX_LENGTH} characters`,
    );
  }
  return title;
};

const parseDescription = (value = "") => {
  if (
    typeof value !== "string" ||
    value.trim().length > DESCRIPTION_MAX_LENGTH
  ) {
    throw new AppError(
      400,
      `Meeting description must not exceed ${DESCRIPTION_MAX_LENGTH} characters`,
    );
  }
  return value.trim();
};

const parseScheduledAt = (value) => {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      value,
    )
  ) {
    throw new AppError(400, "scheduledAt must be an ISO 8601 date-time with a timezone");
  }
  const scheduledAt = new Date(value);
  const datePart = value.slice(0, 10);
  const dateStart = new Date(`${datePart}T00:00:00.000Z`);
  if (
    Number.isNaN(scheduledAt.getTime()) ||
    Number.isNaN(dateStart.getTime()) ||
    dateStart.toISOString().slice(0, 10) !== datePart
  ) {
    throw new AppError(400, "scheduledAt must be a valid date-time");
  }
  return scheduledAt;
};

export const parseCreateMeeting = (body) => {
  const input = requireObject(body);
  return {
    title: parseTitle(input.title),
    description: parseDescription(input.description),
    scheduledAt: parseScheduledAt(input.scheduledAt),
  };
};

export const parseMeetingUpdate = (body) => {
  const input = requireObject(body);
  const update = {};
  if (Object.hasOwn(input, "title")) {
    update.title = parseTitle(input.title);
  }
  if (Object.hasOwn(input, "description")) {
    update.description = parseDescription(input.description);
  }
  if (Object.hasOwn(input, "scheduledAt")) {
    update.scheduledAt = parseScheduledAt(input.scheduledAt);
  }
  if (Object.keys(update).length === 0) {
    throw new AppError(400, "Provide at least one supported meeting field");
  }
  return update;
};

export const parseMeetingListQuery = (query) => {
  const pagination = parseMemberPagination(query);
  let status;
  if (query.status !== undefined) {
    if (
      typeof query.status !== "string" ||
      !MEETING_STATUSES.includes(query.status.toUpperCase())
    ) {
      throw new AppError(400, "Meeting status filter is invalid");
    }
    status = query.status.toUpperCase();
  }
  return { ...pagination, status };
};

const parseUpdateField = (value, label, { required = false } = {}) => {
  if (value === undefined && !required) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new AppError(400, `${label} must be a string`);
  }
  const text = value.trim();
  if ((required && !text) || text.length > UPDATE_MAX_LENGTH) {
    throw new AppError(
      400,
      `${label} must contain ${required ? "1-" : "at most "}${UPDATE_MAX_LENGTH} characters`,
    );
  }
  return text;
};

export const parseCreateMeetingUpdate = (body) => {
  const input = requireObject(body);
  return {
    yesterday: parseUpdateField(input.yesterday, "yesterday", {
      required: true,
    }),
    today: parseUpdateField(input.today, "today", { required: true }),
    blockers: parseUpdateField(input.blockers, "blockers") ?? "",
  };
};

export const parseMeetingUpdateEdit = (body) => {
  const input = requireObject(body);
  const update = {};
  for (const field of ["yesterday", "today", "blockers"]) {
    if (Object.hasOwn(input, field)) {
      update[field] = parseUpdateField(
        input[field],
        field,
        { required: field !== "blockers" },
      );
    }
  }
  if (Object.keys(update).length === 0) {
    throw new AppError(400, "Provide at least one standup field to update");
  }
  return update;
};
