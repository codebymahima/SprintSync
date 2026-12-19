import AppError from "../auth/appError.js";
import Workspace from "./workspace.model.js";
import WorkspaceMembership from "./workspaceMembership.model.js";
import {
  roleHasWorkspaceCapability,
  WORKSPACE_CAPABILITIES,
} from "./workspace.permissions.js";
import { isValidObjectIdParam, parseMemberPagination, parseMembershipUpdate, parseWorkspaceUpdate, parseCreateWorkspace } from "./workspace.validation.js";

export const authenticateWorkspaceRoute = (req, res, next) => {
  if (!isValidObjectIdParam(req.params.workspaceId)) {
    throw new AppError(400, "Workspace ID is invalid");
  }
  next();
};

export const authenticateMembershipRoute = (req, res, next) => {
  if (!isValidObjectIdParam(req.params.membershipId)) {
    throw new AppError(400, "Membership ID is invalid");
  }
  next();
};

export const requireWorkspaceContext = async (req, res, next) => {
  const membership = await WorkspaceMembership.findOne({
    workspaceId: req.params.workspaceId,
    userId: req.auth.userId,
    membershipStatus: "ACTIVE",
  }).select("_id workspaceId userId employeeId workspaceRole membershipStatus joinedAt");

  if (!membership) {
    throw new AppError(404, "Workspace not found");
  }

  const workspace = await Workspace.findById(req.params.workspaceId);
  if (!workspace) {
    throw new AppError(404, "Workspace not found");
  }

  req.workspace = workspace;
  req.workspaceMembership = membership;
  next();
};

export const requireWorkspaceCapability = (capability) => (req, res, next) => {
  if (
    !roleHasWorkspaceCapability(
      req.workspaceMembership.workspaceRole,
      capability,
    )
  ) {
    throw new AppError(403, "You do not have permission for this workspace action");
  }
  if (
    capability !== WORKSPACE_CAPABILITIES.VIEW &&
    req.workspace.status !== "ACTIVE"
  ) {
    throw new AppError(409, "This workspace is read-only");
  }
  next();
};

export const validateCreateWorkspace = (req, res, next) => {
  req.validatedBody = parseCreateWorkspace(req.body);
  next();
};

export const validateWorkspaceUpdate = (req, res, next) => {
  req.validatedBody = parseWorkspaceUpdate(req.body);
  next();
};

export const validateMembershipUpdate = (req, res, next) => {
  req.validatedBody = parseMembershipUpdate(req.body);
  next();
};

export const validateMemberPagination = (req, res, next) => {
  req.pagination = parseMemberPagination(req.query);
  next();
};
