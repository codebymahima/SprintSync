import { roleHasWorkspaceCapability, WORKSPACE_CAPABILITIES } from "../workspaces/workspace.permissions.js";

export const PROJECT_CAPABILITIES = Object.freeze({
  VIEW: "project:view",
  UPDATE: "project:update",
  MANAGE_MEMBERS: "project:manage-members",
  INVITE: "project:invite",
  MANAGE_BACKLOG: "project:manage-backlog",
  ASSIGN_TASKS: "project:assign-tasks",
  UPDATE_TASK_STATUS: "project:update-task-status",
  MANAGE_SPRINTS: "project:manage-sprints",
  CONTROL_SPRINT_LIFECYCLE: "project:control-sprint-lifecycle",
  MANAGE_MEETINGS: "project:manage-meetings",
  VIEW_MEETING_UPDATES: "project:view-meeting-updates",
});

const ROLE_CAPABILITIES = Object.freeze({
  PROJECT_MANAGER: new Set(Object.values(PROJECT_CAPABILITIES)),
  SCRUM_MASTER: new Set([
    PROJECT_CAPABILITIES.VIEW,
    PROJECT_CAPABILITIES.UPDATE_TASK_STATUS,
    PROJECT_CAPABILITIES.CONTROL_SPRINT_LIFECYCLE,
    PROJECT_CAPABILITIES.MANAGE_MEETINGS,
    PROJECT_CAPABILITIES.VIEW_MEETING_UPDATES,
  ]),
  PRODUCT_OWNER: new Set([
    PROJECT_CAPABILITIES.VIEW,
    PROJECT_CAPABILITIES.MANAGE_BACKLOG,
    PROJECT_CAPABILITIES.ASSIGN_TASKS,
    PROJECT_CAPABILITIES.UPDATE_TASK_STATUS,
    PROJECT_CAPABILITIES.MANAGE_SPRINTS,
  ]),
  DEVELOPER: new Set([
    PROJECT_CAPABILITIES.VIEW,
    PROJECT_CAPABILITIES.UPDATE_TASK_STATUS,
  ]),
  TESTER: new Set([
    PROJECT_CAPABILITIES.VIEW,
    PROJECT_CAPABILITIES.UPDATE_TASK_STATUS,
  ]),
});

export const rolesHaveProjectCapability = (roles, capability) =>
  Array.isArray(roles) &&
  roles.some((role) => ROLE_CAPABILITIES[role]?.has(capability) ?? false);

export const isWorkspaceProjectAdmin = (workspaceRole) =>
  roleHasWorkspaceCapability(
    workspaceRole,
    WORKSPACE_CAPABILITIES.MANAGE_MEMBERS,
  );

export const canManageProjectMembers = ({ roles, workspaceRole }) =>
  rolesHaveProjectCapability(roles, PROJECT_CAPABILITIES.MANAGE_MEMBERS) ||
  isWorkspaceProjectAdmin(workspaceRole);

export const canInviteToProject = ({ roles, workspaceRole }) =>
  rolesHaveProjectCapability(roles, PROJECT_CAPABILITIES.INVITE) ||
  isWorkspaceProjectAdmin(workspaceRole);
