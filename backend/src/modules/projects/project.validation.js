import AppError from "../auth/appError.js";
import { isValidObjectIdParam, parseMemberPagination } from "../workspaces/workspace.validation.js";
import {
  normalizeInvitationEmail,
  parseInvitationToken,
} from "../workspaces/workspaceOnboarding.validation.js";
import { PROJECT_ROLES } from "./projectMembership.model.js";

const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9]{1,9}$/;
const PROJECT_NAME_MAX_LENGTH = 100;
const PROJECT_DESCRIPTION_MAX_LENGTH = 2000;

const requireObject = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError(400, "A JSON object is required");
  }
  return value;
};

export const normalizeProjectKey = (value) => {
  if (typeof value !== "string") {
    throw new AppError(400, "Project key must be 2-10 letters or numbers");
  }
  const key = value.trim().toUpperCase();
  if (!PROJECT_KEY_PATTERN.test(key)) {
    throw new AppError(400, "Project key must start with a letter and contain 2-10 letters or numbers");
  }
  return key;
};

const parseProjectName = (value) => {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name.length > PROJECT_NAME_MAX_LENGTH) {
    throw new AppError(400, `Project name must be between 1 and ${PROJECT_NAME_MAX_LENGTH} characters`);
  }
  return name;
};

const parseProjectDescription = (value = "") => {
  if (
    typeof value !== "string" ||
    value.trim().length > PROJECT_DESCRIPTION_MAX_LENGTH
  ) {
    throw new AppError(400, `Project description must be at most ${PROJECT_DESCRIPTION_MAX_LENGTH} characters`);
  }
  return value.trim();
};

export const parseProjectRoles = (value, { allowEmpty = false } = {}) => {
  if (
    !Array.isArray(value) ||
    (!allowEmpty && value.length === 0) ||
    value.some((role) => !PROJECT_ROLES.includes(role)) ||
    new Set(value).size !== value.length
  ) {
    throw new AppError(400, "Select one or more valid project roles");
  }
  return value;
};

export const parseCreateProject = (body) => {
  const input = requireObject(body);
  return {
    name: parseProjectName(input.name),
    key: normalizeProjectKey(input.key),
    description: parseProjectDescription(input.description),
  };
};

export const parseProjectUpdate = (body) => {
  const input = requireObject(body);
  const update = {};
  if (Object.hasOwn(input, "name")) {
    update.name = parseProjectName(input.name);
  }
  if (Object.hasOwn(input, "key")) {
    update.key = normalizeProjectKey(input.key);
  }
  if (Object.hasOwn(input, "description")) {
    update.description = parseProjectDescription(input.description);
  }
  if (Object.hasOwn(input, "status")) {
    if (input.status !== "ARCHIVED") {
      throw new AppError(400, "Projects may only be archived");
    }
    update.status = input.status;
  }
  if (Object.keys(update).length === 0) {
    throw new AppError(400, "Provide a supported project field to update");
  }
  return update;
};

export const parseAddProjectMember = (body) => {
  const input = requireObject(body);
  if (!isValidObjectIdParam(input.userId)) {
    throw new AppError(400, "User ID is invalid");
  }
  return {
    userId: input.userId,
    roles: parseProjectRoles(input.roles),
  };
};

export const parseProjectMemberRoleUpdate = (body) => {
  const input = requireObject(body);
  if (Object.hasOwn(input, "roles")) {
    return { roles: parseProjectRoles(input.roles) };
  }

  const hasAdd = Object.hasOwn(input, "addRoles");
  const hasRemove = Object.hasOwn(input, "removeRoles");
  if (!hasAdd && !hasRemove) {
    throw new AppError(400, "Provide roles, addRoles or removeRoles");
  }
  return {
    addRoles: hasAdd
      ? parseProjectRoles(input.addRoles, { allowEmpty: true })
      : [],
    removeRoles: hasRemove
      ? parseProjectRoles(input.removeRoles, { allowEmpty: true })
      : [],
  };
};

export const parseCreateProjectInvitation = (body) => {
  const input = requireObject(body);
  return {
    invitedEmail: normalizeInvitationEmail(input.invitedEmail),
    roles: parseProjectRoles(input.roles),
  };
};

export const parseProjectInvitationToken = (token) =>
  parseInvitationToken(token);

export const parseProjectPagination = (query) =>
  parseMemberPagination(query);
