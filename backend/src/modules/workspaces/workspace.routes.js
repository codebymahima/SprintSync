import { Router } from "express";
import authenticate from "../auth/auth.middleware.js";
import {
  createWorkspace,
  getWorkspace,
  getWorkspaceMembers,
  getWorkspaces,
  patchWorkspaceMembership,
  updateWorkspace,
} from "./workspace.controller.js";
import {
  authenticateMembershipRoute,
  authenticateWorkspaceRoute,
  requireWorkspaceCapability,
  requireWorkspaceContext,
  validateCreateWorkspace,
  validateMemberPagination,
  validateMembershipUpdate,
  validateWorkspaceUpdate,
} from "./workspace.middleware.js";
import { WORKSPACE_CAPABILITIES } from "./workspace.permissions.js";
import {
  cancelJoinRequest,
  createInvitation,
  getInvitations,
  getJoinRequests,
  reviewJoinRequest,
  revokeInvitation,
  updateJoinCode,
} from "./workspaceOnboarding.controller.js";
import {
  validateInvitationBody,
  validateInvitationId,
  validateInvitationListQuery,
  validateJoinCodeActionBody,
  validateJoinRequestListQuery,
  validateJoinRequestId,
  validateJoinRequestReviewBody,
} from "./workspaceOnboarding.middleware.js";

const router = Router();

router.use(authenticate);
router.post("/", validateCreateWorkspace, createWorkspace);
router.get("/", getWorkspaces);
router.param("workspaceId", authenticateWorkspaceRoute);
router.get(
  "/:workspaceId/members",
  requireWorkspaceContext,
  requireWorkspaceCapability(WORKSPACE_CAPABILITIES.VIEW),
  validateMemberPagination,
  getWorkspaceMembers,
);
router.patch(
  "/:workspaceId/members/:membershipId",
  authenticateMembershipRoute,
  requireWorkspaceContext,
  requireWorkspaceCapability(WORKSPACE_CAPABILITIES.MANAGE_MEMBERS),
  validateMembershipUpdate,
  patchWorkspaceMembership,
);
router.get(
  "/:workspaceId",
  requireWorkspaceContext,
  requireWorkspaceCapability(WORKSPACE_CAPABILITIES.VIEW),
  getWorkspace,
);
router.patch(
  "/:workspaceId",
  requireWorkspaceContext,
  requireWorkspaceCapability(WORKSPACE_CAPABILITIES.UPDATE_SETTINGS),
  validateWorkspaceUpdate,
  updateWorkspace,
);
router.post(
  "/:workspaceId/invitations",
  requireWorkspaceContext,
  requireWorkspaceCapability(WORKSPACE_CAPABILITIES.MANAGE_MEMBERS),
  validateInvitationBody,
  createInvitation,
);
router.get(
  "/:workspaceId/invitations",
  requireWorkspaceContext,
  requireWorkspaceCapability(WORKSPACE_CAPABILITIES.MANAGE_MEMBERS),
  validateInvitationListQuery,
  getInvitations,
);
router.post(
  "/:workspaceId/invitations/:invitationId/revoke",
  validateInvitationId,
  requireWorkspaceContext,
  requireWorkspaceCapability(WORKSPACE_CAPABILITIES.MANAGE_MEMBERS),
  revokeInvitation,
);
router.patch(
  "/:workspaceId/join-code",
  requireWorkspaceContext,
  requireWorkspaceCapability(WORKSPACE_CAPABILITIES.MANAGE_MEMBERS),
  validateJoinCodeActionBody,
  updateJoinCode,
);
router.get(
  "/:workspaceId/join-requests",
  requireWorkspaceContext,
  requireWorkspaceCapability(WORKSPACE_CAPABILITIES.MANAGE_MEMBERS),
  validateJoinRequestListQuery,
  getJoinRequests,
);
router.patch(
  "/:workspaceId/join-requests/:requestId",
  validateJoinRequestId,
  requireWorkspaceContext,
  requireWorkspaceCapability(WORKSPACE_CAPABILITIES.MANAGE_MEMBERS),
  validateJoinRequestReviewBody,
  reviewJoinRequest,
);
router.post(
  "/:workspaceId/join-requests/:requestId/cancel",
  validateJoinRequestId,
  requireWorkspaceContext,
  requireWorkspaceCapability(WORKSPACE_CAPABILITIES.MANAGE_MEMBERS),
  cancelJoinRequest,
);

export default router;
