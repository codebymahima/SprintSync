import AppError from "../auth/appError.js";
import {
  isValidObjectIdParam,
  parseMemberPagination,
} from "../workspaces/workspace.validation.js";
import {
  parseAddProjectMember,
  parseCreateProject,
  parseCreateProjectInvitation,
  parseProjectInvitationToken,
  parseProjectMemberRoleUpdate,
  parseProjectPagination,
  parseProjectUpdate,
} from "./project.validation.js";

const validateId = (value, label) => {
  if (!isValidObjectIdParam(value)) {
    throw new AppError(400, `${label} is invalid`);
  }
};

export const validateWorkspaceId = (req, res, next) => {
  validateId(req.params.workspaceId, "Workspace ID");
  next();
};

export const validateProjectId = (req, res, next) => {
  validateId(req.params.projectId, "Project ID");
  next();
};

export const validateProjectMembershipId = (req, res, next) => {
  validateId(req.params.membershipId, "Project membership ID");
  next();
};

export const validateProjectInvitationId = (req, res, next) => {
  validateId(req.params.invitationId, "Project invitation ID");
  next();
};

export const validateProjectBody = (req, res, next) => {
  req.validatedProjectBody = parseCreateProject(req.body);
  next();
};

export const validateProjectUpdateBody = (req, res, next) => {
  req.validatedProjectBody = parseProjectUpdate(req.body);
  next();
};

export const validateProjectMemberBody = (req, res, next) => {
  req.validatedProjectBody = parseAddProjectMember(req.body);
  next();
};

export const validateProjectMemberRoleBody = (req, res, next) => {
  req.validatedProjectBody = parseProjectMemberRoleUpdate(req.body);
  next();
};

export const validateProjectInvitationBody = (req, res, next) => {
  req.validatedProjectBody = parseCreateProjectInvitation(req.body);
  next();
};

export const validateProjectInvitationToken = (req, res, next) => {
  req.projectInvitationToken = parseProjectInvitationToken(req.params.token);
  next();
};

export const validateProjectPagination = (req, res, next) => {
  req.projectPagination = parseProjectPagination(req.query);
  next();
};

export const validateProjectInvitationQuery = (req, res, next) => {
  const { page, limit } = parseMemberPagination(req.query);
  const status = req.query.status?.toUpperCase();
  if (
    status !== undefined &&
    !["PENDING", "ACCEPTED", "REVOKED", "EXPIRED"].includes(status)
  ) {
    throw new AppError(400, "Project invitation status filter is invalid");
  }
  req.projectPagination = { page, limit, status };
  next();
};
