import { Router } from "express";
import authenticate from "../auth/auth.middleware.js";
import {
  requireWorkspaceCapability,
  requireWorkspaceContext,
} from "../workspaces/workspace.middleware.js";
import { WORKSPACE_CAPABILITIES } from "../workspaces/workspace.permissions.js";
import {
  deleteProjectMember,
  getProjectDetails,
  getProjectInvitations,
  getProjectMembers,
  getWorkspaceProjects,
  patchProject,
  patchProjectMember,
  postProjectInvitation,
  postProjectInvitationAcceptance,
  postProjectInvitationPreview,
  postProjectMember,
  postRevokeProjectInvitation,
  createWorkspaceProject,
} from "./project.controller.js";
import {
  validateProjectBody,
  validateProjectId,
  validateProjectInvitationBody,
  validateProjectInvitationId,
  validateProjectInvitationQuery,
  validateProjectInvitationToken,
  validateProjectMemberBody,
  validateProjectMembershipId,
  validateProjectMemberRoleBody,
  validateProjectPagination,
  validateProjectUpdateBody,
  validateWorkspaceId,
} from "./project.middleware.js";

const router = Router();

router.use(authenticate);
router.get(
  "/workspaces/:workspaceId/projects",
  validateWorkspaceId,
  requireWorkspaceContext,
  requireWorkspaceCapability(WORKSPACE_CAPABILITIES.VIEW),
  validateProjectPagination,
  getWorkspaceProjects,
);
router.post(
  "/workspaces/:workspaceId/projects",
  validateWorkspaceId,
  requireWorkspaceContext,
  requireWorkspaceCapability(WORKSPACE_CAPABILITIES.UPDATE_SETTINGS),
  validateProjectBody,
  createWorkspaceProject,
);

router.get(
  "/projects/:projectId",
  validateProjectId,
  getProjectDetails,
);
router.patch(
  "/projects/:projectId",
  validateProjectId,
  validateProjectUpdateBody,
  patchProject,
);
router.get(
  "/projects/:projectId/members",
  validateProjectId,
  validateProjectPagination,
  getProjectMembers,
);
router.post(
  "/projects/:projectId/members",
  validateProjectId,
  validateProjectMemberBody,
  postProjectMember,
);
router.patch(
  "/projects/:projectId/members/:membershipId",
  validateProjectId,
  validateProjectMembershipId,
  validateProjectMemberRoleBody,
  patchProjectMember,
);
router.delete(
  "/projects/:projectId/members/:membershipId",
  validateProjectId,
  validateProjectMembershipId,
  deleteProjectMember,
);
router.post(
  "/projects/:projectId/invitations",
  validateProjectId,
  validateProjectInvitationBody,
  postProjectInvitation,
);
router.get(
  "/projects/:projectId/invitations",
  validateProjectId,
  validateProjectInvitationQuery,
  getProjectInvitations,
);
router.post(
  "/projects/:projectId/invitations/:invitationId/revoke",
  validateProjectId,
  validateProjectInvitationId,
  postRevokeProjectInvitation,
);
router.post(
  "/project-invitations/:token/preview",
  validateProjectInvitationToken,
  postProjectInvitationPreview,
);
router.post(
  "/project-invitations/:token/accept",
  validateProjectInvitationToken,
  postProjectInvitationAcceptance,
);

export default router;
