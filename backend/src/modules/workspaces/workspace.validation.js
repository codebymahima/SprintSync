import mongoose from "mongoose";
import AppError from "../auth/appError.js";

const EMPLOYEE_ID_PATTERN = /^[A-Z0-9][A-Z0-9._-]{0,63}$/;
const WORKSPACE_NAME_MAX_LENGTH = 100;
const DESCRIPTION_MAX_LENGTH = 2000;

const requireObject = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError(400, "A JSON object is required");
  }

  return value;
};

const parseName = (value) => {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name.length > WORKSPACE_NAME_MAX_LENGTH) {
    throw new AppError(
      400,
      `Workspace name must be between 1 and ${WORKSPACE_NAME_MAX_LENGTH} characters`,
    );
  }
  return name;
};

const parseDescription = (value = "") => {
  if (typeof value !== "string" || value.trim().length > DESCRIPTION_MAX_LENGTH) {
    throw new AppError(
      400,
      `Description must be at most ${DESCRIPTION_MAX_LENGTH} characters`,
    );
  }
  return value.trim();
};

export const normalizeEmployeeId = (value) => {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== "string") {
    throw new AppError(400, "Employee ID must be a string");
  }

  const employeeId = value.trim().toUpperCase();
  if (!EMPLOYEE_ID_PATTERN.test(employeeId)) {
    throw new AppError(
      400,
      "Employee ID must use 1-64 letters, numbers, dots, underscores or hyphens",
    );
  }

  return employeeId;
};

export const slugifyWorkspaceName = (name) =>
  name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
    .replace(/-+$/g, "") || "workspace";

export const workspaceSlugCandidate = (baseSlug, attempt) => {
  if (attempt === 0) {
    return baseSlug;
  }

  const suffix = `-${attempt + 1}`;
  return `${baseSlug.slice(0, 100 - suffix.length).replace(/-+$/g, "")}${suffix}`;
};

export const isValidObjectIdParam = (value) =>
  typeof value === "string" &&
  /^[a-f\d]{24}$/i.test(value) &&
  mongoose.isValidObjectId(value);

export const parseCreateWorkspace = (body) => {
  const input = requireObject(body);
  const employeeIdRequired = Object.hasOwn(input, "employeeIdRequired")
    ? input.employeeIdRequired
    : false;
  if (typeof employeeIdRequired !== "boolean") {
    throw new AppError(400, "employeeIdRequired must be a boolean");
  }

  const employeeId = normalizeEmployeeId(input.employeeId);
  if (employeeIdRequired && !employeeId) {
    throw new AppError(
      400,
      "An employee ID is required for the workspace owner",
    );
  }

  return {
    name: parseName(input.name),
    description: parseDescription(input.description),
    employeeIdRequired,
    employeeId,
  };
};

export const parseWorkspaceUpdate = (body) => {
  const input = requireObject(body);
  const update = {};

  if (Object.hasOwn(input, "name")) {
    update.name = parseName(input.name);
  }
  if (Object.hasOwn(input, "description")) {
    update.description = parseDescription(input.description);
  }
  if (Object.hasOwn(input, "employeeIdRequired")) {
    if (typeof input.employeeIdRequired !== "boolean") {
      throw new AppError(400, "employeeIdRequired must be a boolean");
    }
    update.employeeIdRequired = input.employeeIdRequired;
  }

  if (Object.keys(update).length === 0) {
    throw new AppError(400, "Provide a supported workspace setting to update");
  }

  return update;
};

export const parseMembershipUpdate = (body) => {
  const input = requireObject(body);
  const update = {};

  if (Object.hasOwn(input, "workspaceRole")) {
    if (!["ADMIN", "MEMBER"].includes(input.workspaceRole)) {
      throw new AppError(400, "Workspace role must be ADMIN or MEMBER");
    }
    update.workspaceRole = input.workspaceRole;
  }
  if (Object.hasOwn(input, "membershipStatus")) {
    if (!["ACTIVE", "SUSPENDED", "REMOVED"].includes(input.membershipStatus)) {
      throw new AppError(
        400,
        "Membership status must be ACTIVE, SUSPENDED or REMOVED",
      );
    }
    update.membershipStatus = input.membershipStatus;
  }
  if (Object.hasOwn(input, "employeeId")) {
    update.employeeId = normalizeEmployeeId(input.employeeId);
  }

  if (Object.keys(update).length === 0) {
    throw new AppError(400, "Provide a supported membership field to update");
  }

  return update;
};

export const parseMemberPagination = (query) => {
  const parseInteger = (value, fallback, maximum) => {
    if (value === undefined) {
      return fallback;
    }
    if (!/^\d+$/.test(value)) {
      throw new AppError(400, "Pagination values must be positive integers");
    }
    const parsed = Number(value);
    if (parsed < 1 || parsed > maximum) {
      throw new AppError(400, "Pagination value is outside the allowed range");
    }
    return parsed;
  };

  return {
    page: parseInteger(query.page, 1, Number.MAX_SAFE_INTEGER),
    limit: parseInteger(query.limit, 25, 100),
  };
};
