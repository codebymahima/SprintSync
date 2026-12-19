import { createHash, randomBytes, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import AppError from "../auth/appError.js";
import { appendActivity } from "../activity/activityLog.service.js";
import User from "../auth/user.model.js";
import Workspace from "../workspaces/workspace.model.js";
import WorkspaceMembership from "../workspaces/workspaceMembership.model.js";
import { getInvitationExpiryMs } from "../workspaces/workspaceOnboarding.config.js";
import {
  canInviteToProject,
  canManageProjectMembers,
  isWorkspaceProjectAdmin,
  PROJECT_CAPABILITIES,
  rolesHaveProjectCapability,
} from "./project.permissions.js";
import Project from "./project.model.js";
import ProjectInvitation from "./projectInvitation.model.js";
import ProjectMembership, { PROJECT_ROLES } from "./projectMembership.model.js";
import { normalizeInvitationEmail } from "../workspaces/workspaceOnboarding.validation.js";
import { createInAppNotification } from "../notifications/notification.service.js";

const hashToken = (token) =>
  createHash("sha256").update(token, "utf8").digest("hex");
const makeInvitationToken = () => randomBytes(32).toString("base64url");
const applySession = (query, session) =>
  session ? query.session(session) : query;

const serializeProject = (project) => ({
  id: project._id.toString(),
  workspaceId: project.workspaceId.toString(),
  name: project.name,
  key: project.key,
  description: project.description,
  status: project.status,
  createdBy: project.createdBy.toString(),
  nextTaskNumber: project.nextTaskNumber,
  createdAt: project.createdAt,
  updatedAt: project.updatedAt,
});

const serializeProjectMember = (membership) => {
  const user = membership.userId;
  const assignedBy = membership.assignedBy;
  return {
    id: membership._id.toString(),
    workspaceId: membership.workspaceId.toString(),
    projectId: membership.projectId.toString(),
    user: user
      ? typeof user.name === "string"
        ? {
            id: user._id.toString(),
            name: user.name,
            email: user.email,
            avatar: user.avatar ?? null,
          }
        : { id: user.toString() }
      : null,
    roles: membership.roles,
    membershipStatus: membership.membershipStatus,
    assignedBy:
      assignedBy && typeof assignedBy.name === "string"
        ? {
            id: assignedBy._id.toString(),
            name: assignedBy.name,
            email: assignedBy.email,
          }
        : assignedBy?.toString() ?? null,
    joinedAt: membership.joinedAt,
    removedAt: membership.removedAt,
    createdAt: membership.createdAt,
    updatedAt: membership.updatedAt,
  };
};

const serializeInvitation = (invitation, now = new Date()) => ({
  id: invitation._id.toString(),
  workspaceId: invitation.workspaceId.toString(),
  projectId: invitation.projectId.toString(),
  invitedEmail: invitation.invitedEmail,
  roles: invitation.roles,
  status:
    invitation.status === "PENDING" && invitation.expiresAt <= now
      ? "EXPIRED"
      : invitation.status,
  invitedBy:
    invitation.invitedBy && typeof invitation.invitedBy.name === "string"
      ? {
          id: invitation.invitedBy._id.toString(),
          name: invitation.invitedBy.name,
          email: invitation.invitedBy.email,
        }
      : invitation.invitedBy.toString(),
  expiresAt: invitation.expiresAt,
  acceptedAt: invitation.acceptedAt,
  revokedAt: invitation.revokedAt,
  createdAt: invitation.createdAt,
});

const isTransactionUnavailable = (error) =>
  [20, 303].includes(error?.code) ||
  /Transaction numbers are only allowed|transactions are not supported|replica set member or mongos/i.test(
    error?.message ?? "",
  );

const withTransaction = async (operation) => {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await operation(session);
    });
    return result;
  } catch (error) {
    if (isTransactionUnavailable(error)) {
      throw new AppError(503, "Project changes require MongoDB transaction support");
    }
    throw error;
  } finally {
    await session.endSession();
  }
};

const mapDuplicateError = (error, message = "A matching project record already exists") => {
  if (error?.code === 11000) {
    throw new AppError(409, message);
  }
  throw error;
};

const lockWorkspace = async (session, workspaceId) => {
  const workspace = await Workspace.findById(workspaceId).session(session);
  if (!workspace) {
    throw new AppError(404, "Workspace not found");
  }
  if (workspace.status !== "ACTIVE") {
    throw new AppError(409, "Workspace is read-only");
  }
  await Workspace.updateOne(
    { _id: workspaceId },
    { $inc: { __v: 1 } },
    { session },
  );
  return workspace;
};

const findWorkspaceMembership = async (workspaceId, userId, session) =>
  applySession(
    WorkspaceMembership.findOne({
      workspaceId,
      userId,
      membershipStatus: "ACTIVE",
    }).select("workspaceRole"),
    session,
  );

const loadProjectContext = async (projectId, userId, session) => {
  const project = await applySession(Project.findById(projectId), session);
  if (!project) {
    throw new AppError(404, "Project not found");
  }
  const workspace = await applySession(
    Workspace.findById(project.workspaceId),
    session,
  );
  const workspaceMembership = await findWorkspaceMembership(
    project.workspaceId,
    userId,
    session,
  );
  const projectMembership = await applySession(
    ProjectMembership.findOne({
      workspaceId: project.workspaceId,
      projectId: project._id,
      userId,
      membershipStatus: "ACTIVE",
    }).select("roles membershipStatus"),
    session,
  );
  if (!workspace || !workspaceMembership) {
    throw new AppError(404, "Project not found");
  }
  return { project, workspace, workspaceMembership, projectMembership };
};

const assertProjectCapability = (context, capability) => {
  const roles = context.projectMembership?.roles ?? [];
  const workspaceRole = context.workspaceMembership.workspaceRole;
  const allowed =
    capability === PROJECT_CAPABILITIES.MANAGE_MEMBERS
      ? canManageProjectMembers({ roles, workspaceRole })
      : capability === PROJECT_CAPABILITIES.INVITE
        ? canInviteToProject({ roles, workspaceRole })
        : rolesHaveProjectCapability(roles, capability);
  if (!allowed) {
    throw new AppError(403, "You do not have permission for this project action");
  }
};

const assertProjectWritable = ({ project, workspace }) => {
  if (workspace.status !== "ACTIVE") {
    throw new AppError(409, "Workspace is read-only");
  }
  if (project.status !== "ACTIVE") {
    throw new AppError(409, "Archived projects are read-only");
  }
};

const serializeMemberResult = async (membership, session) => {
  const member = await ProjectMembership.findById(membership._id)
    .session(session)
    .populate({ path: "userId", select: "name email avatar" })
    .populate({ path: "assignedBy", select: "name email" })
    .lean();
  return serializeProjectMember(member);
};

const orderedRoles = (roles) => [
  ...new Set(roles),
].sort((a, b) => PROJECT_ROLES.indexOf(a) - PROJECT_ROLES.indexOf(b));

export const createProject = async (
  workspaceId,
  actorUserId,
  input,
) => {
  const operationId = randomUUID();
  try {
    return await withTransaction(async (session) => {
      await lockWorkspace(session, workspaceId);
      const actorMembership = await findWorkspaceMembership(
        workspaceId,
        actorUserId,
        session,
      );
      if (!isWorkspaceProjectAdmin(actorMembership?.workspaceRole)) {
        throw new AppError(403, "Only workspace owners and admins can create projects");
      }

      const [project] = await Project.create(
        [
          {
            workspaceId,
            ...input,
            status: "ACTIVE",
            createdBy: actorUserId,
            nextTaskNumber: 1,
          },
        ],
        { session },
      );
      const [membership] = await ProjectMembership.create(
        [
          {
            workspaceId,
            projectId: project._id,
            userId: actorUserId,
            roles: ["PROJECT_MANAGER"],
            membershipStatus: "ACTIVE",
            assignedBy: actorUserId,
          },
        ],
        { session },
      );
      await appendActivity({
        session,
        eventKey: `${operationId}:project-created`,
        workspaceId: project.workspaceId,
        projectId: project._id,
        actorId: actorUserId,
        action: "PROJECT_CREATED",
        entityType: "PROJECT",
        entityId: project._id,
        description: `Created project ${project.key}.`,
        metadata: { entityKey: project.key },
      });
      await appendActivity({
        session,
        eventKey: `${operationId}:creator-member-added`,
        workspaceId: project.workspaceId,
        projectId: project._id,
        actorId: actorUserId,
        action: "PROJECT_MEMBER_ADDED",
        entityType: "PROJECT_MEMBER",
        entityId: membership._id,
        description: "Added the project creator as Project Manager.",
      });
      return {
        project: serializeProject(project),
        membership: serializeProjectMember({
          ...membership.toObject(),
          userId: await User.findById(actorUserId)
            .select("name email avatar")
            .session(session)
            .lean(),
          assignedBy: await User.findById(actorUserId)
            .select("name email")
            .session(session)
            .lean(),
        }),
      };
    });
  } catch (error) {
    mapDuplicateError(error, "A project with this key already exists in the workspace");
  }
};

export const listWorkspaceProjects = async (
  workspaceId,
  userId,
  { page, limit },
) => {
  const [workspace, workspaceMembership] = await Promise.all([
    Workspace.findById(workspaceId).select("_id"),
    WorkspaceMembership.findOne({
      workspaceId,
      userId,
      membershipStatus: "ACTIVE",
    }).select("_id"),
  ]);
  if (!workspace || !workspaceMembership) {
    throw new AppError(404, "Workspace not found");
  }
  const filter = {
    workspaceId,
    userId,
    membershipStatus: "ACTIVE",
  };
  const [memberships, total] = await Promise.all([
    ProjectMembership.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate({
        path: "projectId",
        select: "workspaceId name key description status createdBy nextTaskNumber createdAt updatedAt",
      })
      .lean(),
    ProjectMembership.countDocuments(filter),
  ]);
  const projects = memberships
    .filter(
      (membership) =>
        membership.projectId &&
        membership.projectId.workspaceId.toString() === workspaceId.toString(),
    )
    .map((membership) => ({
      ...serializeProject(membership.projectId),
      roles: membership.roles,
    }));
  return {
    projects,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getProject = async (projectId, userId) => {
  const context = await loadProjectContext(projectId, userId);
  assertProjectCapability(context, PROJECT_CAPABILITIES.VIEW);
  return {
    project: serializeProject(context.project),
    membership: {
      roles: context.projectMembership.roles,
      membershipStatus: context.projectMembership.membershipStatus,
    },
    permissions: {
      canUpdate: rolesHaveProjectCapability(
        context.projectMembership.roles,
        PROJECT_CAPABILITIES.UPDATE,
      ),
      canManageBacklog: rolesHaveProjectCapability(
        context.projectMembership.roles,
        PROJECT_CAPABILITIES.MANAGE_BACKLOG,
      ),
      canAssignTasks: rolesHaveProjectCapability(
        context.projectMembership.roles,
        PROJECT_CAPABILITIES.ASSIGN_TASKS,
      ),
      canUpdateTaskStatus: rolesHaveProjectCapability(
        context.projectMembership.roles,
        PROJECT_CAPABILITIES.UPDATE_TASK_STATUS,
      ),
      canManageSprints: rolesHaveProjectCapability(
        context.projectMembership.roles,
        PROJECT_CAPABILITIES.MANAGE_SPRINTS,
      ),
      canControlSprintLifecycle: rolesHaveProjectCapability(
        context.projectMembership.roles,
        PROJECT_CAPABILITIES.CONTROL_SPRINT_LIFECYCLE,
      ),
      canManageMeetings: rolesHaveProjectCapability(
        context.projectMembership.roles,
        PROJECT_CAPABILITIES.MANAGE_MEETINGS,
      ),
      canViewMeetingUpdates: rolesHaveProjectCapability(
        context.projectMembership.roles,
        PROJECT_CAPABILITIES.VIEW_MEETING_UPDATES,
      ),
      canManageMembers: canManageProjectMembers({
        roles: context.projectMembership.roles,
        workspaceRole: context.workspaceMembership.workspaceRole,
      }),
      canInvite: canInviteToProject({
        roles: context.projectMembership.roles,
        workspaceRole: context.workspaceMembership.workspaceRole,
      }),
    },
  };
};

export const updateProject = async (projectId, actorUserId, input) => {
  const operationId = randomUUID();
  try {
    return await withTransaction(async (session) => {
      const context = await loadProjectContext(projectId, actorUserId, session);
      assertProjectCapability(context, PROJECT_CAPABILITIES.UPDATE);
      assertProjectWritable(context);
      const changedFields = Object.keys(input).filter(
        (field) => context.project[field] !== input[field],
      );
      if (changedFields.length === 0) {
        return { project: serializeProject(context.project) };
      }
      await Workspace.updateOne(
        { _id: context.project.workspaceId },
        { $inc: { __v: 1 } },
        { session },
      );
      const project = await Project.findOneAndUpdate(
        { _id: projectId, workspaceId: context.project.workspaceId },
        { $set: input },
        { new: true, runValidators: true, session },
      );
      await appendActivity({
        session,
        eventKey: `${operationId}:project-updated`,
        workspaceId: project.workspaceId,
        projectId: project._id,
        actorId: actorUserId,
        action: "PROJECT_UPDATED",
        entityType: "PROJECT",
        entityId: project._id,
        description: `Updated project ${project.key}.`,
        metadata: { entityKey: project.key, changedFields },
      });
      return { project: serializeProject(project) };
    });
  } catch (error) {
    mapDuplicateError(error, "A project with this key already exists in the workspace");
  }
};

export const listProjectMembers = async (
  projectId,
  userId,
  { page, limit },
) => {
  const context = await loadProjectContext(projectId, userId);
  const isProjectMember = Boolean(context.projectMembership);
  if (
    !isProjectMember &&
    !isWorkspaceProjectAdmin(context.workspaceMembership.workspaceRole)
  ) {
    throw new AppError(403, "You do not have permission to view project members");
  }
  const filter = {
    workspaceId: context.project.workspaceId,
    projectId: context.project._id,
  };
  const [memberships, total] = await Promise.all([
    ProjectMembership.find(filter)
      .sort({ joinedAt: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate({ path: "userId", select: "name email avatar" })
      .populate({ path: "assignedBy", select: "name email" })
      .lean(),
    ProjectMembership.countDocuments(filter),
  ]);
  return {
    members: memberships.map(serializeProjectMember),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const addProjectMember = async (
  projectId,
  actorUserId,
  { userId, roles },
) => {
  const operationId = randomUUID();
  try {
    return await withTransaction(async (session) => {
      const context = await loadProjectContext(projectId, actorUserId, session);
      assertProjectCapability(context, PROJECT_CAPABILITIES.MANAGE_MEMBERS);
      assertProjectWritable(context);
      await Workspace.updateOne(
        { _id: context.project.workspaceId },
        { $inc: { __v: 1 } },
        { session },
      );
      const workspaceMembership = await findWorkspaceMembership(
        context.project.workspaceId,
        userId,
        session,
      );
      if (!workspaceMembership) {
        throw new AppError(
          409,
          "The user must have active membership in this workspace before joining the project",
        );
      }
      if (userId.toString() === actorUserId.toString()) {
        throw new AppError(403, "You cannot assign project roles to yourself");
      }

      let membership = await ProjectMembership.findOne({
        workspaceId: context.project.workspaceId,
        projectId: context.project._id,
        userId,
      }).session(session);
      if (membership?.membershipStatus === "ACTIVE") {
        throw new AppError(409, "The user is already an active project member");
      }
      if (membership?.membershipStatus === "SUSPENDED") {
        throw new AppError(409, "A suspended project membership must be reactivated explicitly");
      }
      if (membership) {
        membership.roles = roles;
        membership.membershipStatus = "ACTIVE";
        membership.assignedBy = actorUserId;
        membership.joinedAt = new Date();
        membership.removedAt = null;
        await membership.save({ session });
      } else {
        [membership] = await ProjectMembership.create(
          [
            {
              workspaceId: context.project.workspaceId,
              projectId: context.project._id,
              userId,
              roles,
              membershipStatus: "ACTIVE",
              assignedBy: actorUserId,
            },
          ],
          { session },
        );
      }
      await appendActivity({
        session,
        eventKey: `${operationId}:project-member-added`,
        workspaceId: context.project.workspaceId,
        projectId: context.project._id,
        actorId: actorUserId,
        action: "PROJECT_MEMBER_ADDED",
        entityType: "PROJECT_MEMBER",
        entityId: membership._id,
        description: `Added a member to project ${context.project.key} with roles ${roles.join(", ")}.`,
        metadata: {
          entityKey: context.project.key,
          changedFields: ["roles"],
        },
      });
      await createInAppNotification({
        session,
        operationId,
        actorId: actorUserId,
        recipientId: userId,
        workspaceId: context.project.workspaceId,
        projectId: context.project._id,
        type: "PROJECT_MEMBER_ADDED",
        title: "Added to a project",
        message: "You were added to a project.",
        relatedEntityType: "PROJECT",
        relatedEntityId: context.project._id,
      });
      return { membership: await serializeMemberResult(membership, session) };
    });
  } catch (error) {
    mapDuplicateError(error, "The user already has a project membership");
  }
};

export const updateProjectMemberRoles = async (
  projectId,
  membershipId,
  actorUserId,
  input,
) => {
  const operationId = randomUUID();
  return withTransaction(async (session) => {
    const context = await loadProjectContext(projectId, actorUserId, session);
    assertProjectCapability(context, PROJECT_CAPABILITIES.MANAGE_MEMBERS);
    assertProjectWritable(context);
    await Workspace.updateOne(
      { _id: context.project.workspaceId },
      { $inc: { __v: 1 } },
      { session },
    );
    const membership = await ProjectMembership.findOne({
      _id: membershipId,
      workspaceId: context.project.workspaceId,
      projectId: context.project._id,
    }).session(session);
    if (!membership) {
      throw new AppError(404, "Project membership not found");
    }
    if (membership.membershipStatus !== "ACTIVE") {
      throw new AppError(409, "Only active project memberships can change roles");
    }
    if (
      !(await findWorkspaceMembership(
        context.project.workspaceId,
        membership.userId,
        session,
      ))
    ) {
      throw new AppError(409, "The user no longer has active workspace membership");
    }

    const previousRoles = [...membership.roles];
    let roles;
    if (input.roles) {
      roles = input.roles;
    } else {
      const next = new Set(membership.roles);
      input.addRoles.forEach((role) => next.add(role));
      input.removeRoles.forEach((role) => next.delete(role));
      roles = [...next];
    }
    if (roles.length === 0) {
      throw new AppError(400, "A project member must retain at least one role");
    }
    if (
      membership.userId.toString() === actorUserId.toString() &&
      !membership.roles.includes("PROJECT_MANAGER") &&
      roles.includes("PROJECT_MANAGER")
    ) {
      throw new AppError(403, "You cannot assign yourself the Project Manager role");
    }
    membership.roles = orderedRoles(roles);
    membership.assignedBy = actorUserId;
    await membership.save({ session });
    if (
      previousRoles.length !== membership.roles.length ||
      previousRoles.some((role, index) => role !== membership.roles[index])
    ) {
      await appendActivity({
        session,
        eventKey: `${operationId}:project-member-roles-changed`,
        workspaceId: context.project.workspaceId,
        projectId: context.project._id,
        actorId: actorUserId,
        action: "PROJECT_MEMBER_ROLES_CHANGED",
        entityType: "PROJECT_MEMBER",
        entityId: membership._id,
        description: `Changed project roles for a member of ${context.project.key}.`,
        metadata: { entityKey: context.project.key, changedFields: ["roles"] },
      });
    }
    return { membership: await serializeMemberResult(membership, session) };
  });
};

export const removeProjectMember = async (
  projectId,
  membershipId,
  actorUserId,
) => {
  const operationId = randomUUID();
  return withTransaction(async (session) => {
    const context = await loadProjectContext(projectId, actorUserId, session);
    assertProjectCapability(context, PROJECT_CAPABILITIES.MANAGE_MEMBERS);
    assertProjectWritable(context);
    await Workspace.updateOne(
      { _id: context.project.workspaceId },
      { $inc: { __v: 1 } },
      { session },
    );
    const membership = await ProjectMembership.findOne({
      _id: membershipId,
      workspaceId: context.project.workspaceId,
      projectId: context.project._id,
    }).session(session);
    if (!membership) {
      throw new AppError(404, "Project membership not found");
    }
    if (membership.membershipStatus !== "ACTIVE") {
      throw new AppError(409, "Only active project memberships can be removed");
    }
    membership.membershipStatus = "REMOVED";
    membership.removedAt = new Date();
    await membership.save({ session });
    await appendActivity({
      session,
      eventKey: `${operationId}:project-member-removed`,
      workspaceId: context.project.workspaceId,
      projectId: context.project._id,
      actorId: actorUserId,
      action: "PROJECT_MEMBER_REMOVED",
      entityType: "PROJECT_MEMBER",
      entityId: membership._id,
      description: `Removed a member from project ${context.project.key}.`,
      metadata: { entityKey: context.project.key },
    });
    return { membership: await serializeMemberResult(membership, session) };
  });
};

export const createProjectInvitation = async (
  projectId,
  actorUserId,
  { invitedEmail: invitedEmailInput, roles },
) => {
  const operationId = randomUUID();
  const invitedEmail = normalizeInvitationEmail(invitedEmailInput);
  const token = makeInvitationToken();
  const tokenHash = hashToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + getInvitationExpiryMs());
  try {
    const invitation = await withTransaction(async (session) => {
      const context = await loadProjectContext(projectId, actorUserId, session);
      assertProjectCapability(context, PROJECT_CAPABILITIES.INVITE);
      assertProjectWritable(context);
      await Workspace.updateOne(
        { _id: context.project.workspaceId },
        { $inc: { __v: 1 } },
        { session },
      );
      const invitedUser = await User.findOne({ email: invitedEmail })
        .select("_id")
        .session(session);
      const actor = await User.findById(actorUserId)
        .select("email")
        .session(session);
      if (
        actor?.email.trim().toLowerCase() === invitedEmail
      ) {
        throw new AppError(403, "You cannot invite yourself to assign project roles");
      }
      if (
        invitedUser &&
        (await ProjectMembership.exists({
          projectId: context.project._id,
          userId: invitedUser._id,
          membershipStatus: "ACTIVE",
        }).session(session))
      ) {
        throw new AppError(409, "This user is already an active project member");
      }
      await ProjectInvitation.updateMany(
        {
          projectId: context.project._id,
          invitedEmail,
          status: "PENDING",
          expiresAt: { $lte: now },
        },
        { $set: { status: "EXPIRED" } },
        { session },
      );
      const existing = await ProjectInvitation.exists({
        projectId: context.project._id,
        invitedEmail,
        status: "PENDING",
        expiresAt: { $gt: now },
      }).session(session);
      if (existing) {
        throw new AppError(409, "A pending invitation already exists for this email");
      }
      const [created] = await ProjectInvitation.create(
        [
          {
            workspaceId: context.project.workspaceId,
            projectId: context.project._id,
            invitedEmail,
            tokenHash,
            roles,
            status: "PENDING",
            invitedBy: actorUserId,
            expiresAt,
          },
        ],
        { session },
      );
      await appendActivity({
        session,
        eventKey: `${operationId}:project-invitation-created`,
        workspaceId: context.project.workspaceId,
        projectId: context.project._id,
        actorId: actorUserId,
        action: "PROJECT_INVITATION_CREATED",
        entityType: "PROJECT_INVITATION",
        entityId: created._id,
        description: `Created an invitation for project ${context.project.key}.`,
        metadata: { entityKey: context.project.key },
      });
      return created;
    });
    const inviter = await User.findById(actorUserId)
      .select("name email")
      .lean();
    return {
      invitation: serializeInvitation({
        ...invitation.toObject(),
        invitedBy: inviter,
      }),
      invitationToken: token,
    };
  } catch (error) {
    mapDuplicateError(error, "A pending invitation already exists for this email");
  }
};

export const listProjectInvitations = async (
  projectId,
  userId,
  { page, limit, status },
) => {
  const context = await loadProjectContext(projectId, userId);
  assertProjectCapability(context, PROJECT_CAPABILITIES.INVITE);
  const now = new Date();
  const filter = { workspaceId: context.project.workspaceId, projectId };
  if (status === "EXPIRED") {
    filter.$or = [
      { status: "EXPIRED" },
      { status: "PENDING", expiresAt: { $lte: now } },
    ];
  } else if (status === "PENDING") {
    filter.status = "PENDING";
    filter.expiresAt = { $gt: now };
  } else if (status) {
    filter.status = status;
  }
  const [invitations, total] = await Promise.all([
    ProjectInvitation.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate({ path: "invitedBy", select: "name email" })
      .lean(),
    ProjectInvitation.countDocuments(filter),
  ]);
  return {
    invitations: invitations.map((invitation) =>
      serializeInvitation(invitation, now),
    ),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const revokeProjectInvitation = async (
  projectId,
  invitationId,
  actorUserId,
) => {
  const operationId = randomUUID();
  return withTransaction(async (session) => {
    const context = await loadProjectContext(projectId, actorUserId, session);
    assertProjectCapability(context, PROJECT_CAPABILITIES.INVITE);
    assertProjectWritable(context);
    await Workspace.updateOne(
      { _id: context.project.workspaceId },
      { $inc: { __v: 1 } },
      { session },
    );
    const invitation = await ProjectInvitation.findOne({
      _id: invitationId,
      projectId: context.project._id,
      workspaceId: context.project.workspaceId,
    }).session(session);
    if (!invitation) {
      throw new AppError(404, "Project invitation not found");
    }
    if (invitation.status !== "PENDING" || invitation.expiresAt <= new Date()) {
      throw new AppError(409, "Only pending project invitations can be revoked");
    }
    invitation.status = "REVOKED";
    invitation.revokedAt = new Date();
    await invitation.save({ session });
    await appendActivity({
      session,
      eventKey: `${operationId}:project-invitation-revoked`,
      workspaceId: context.project.workspaceId,
      projectId: context.project._id,
      actorId: actorUserId,
      action: "PROJECT_INVITATION_REVOKED",
      entityType: "PROJECT_INVITATION",
      entityId: invitation._id,
      description: `Revoked an invitation for project ${context.project.key}.`,
      metadata: { entityKey: context.project.key },
    });
    return { invitation: serializeInvitation(invitation) };
  });
};

export const previewProjectInvitation = async (rawToken, userId) => {
  const invitation = await ProjectInvitation.findOne({
    tokenHash: hashToken(rawToken),
    status: "PENDING",
    expiresAt: { $gt: new Date() },
  })
    .select("workspaceId projectId invitedEmail roles expiresAt")
    .lean();
  if (!invitation) {
    throw new AppError(404, "Project invitation is invalid, expired or revoked");
  }
  const [project, workspace, user, workspaceMembership] = await Promise.all([
    Project.findById(invitation.projectId)
      .select("workspaceId name key status")
      .lean(),
    Workspace.findById(invitation.workspaceId)
      .select("name slug status")
      .lean(),
    User.findById(userId).select("email").lean(),
    WorkspaceMembership.findOne({
      workspaceId: invitation.workspaceId,
      userId,
      membershipStatus: "ACTIVE",
    })
      .select("_id")
      .lean(),
  ]);
  if (
    !project ||
    !workspace ||
    project.workspaceId.toString() !== invitation.workspaceId.toString() ||
    project.status !== "ACTIVE" ||
    workspace.status !== "ACTIVE"
  ) {
    throw new AppError(404, "Project invitation is invalid, expired or revoked");
  }
  return {
    invitation: {
      invitedEmail: invitation.invitedEmail,
      roles: invitation.roles,
      expiresAt: invitation.expiresAt,
    },
    project: {
      id: project._id.toString(),
      name: project.name,
      key: project.key,
    },
    workspace: {
      id: workspace._id.toString(),
      name: workspace.name,
      slug: workspace.slug,
    },
    emailMatches:
      Boolean(user) &&
      user.email.trim().toLowerCase() === invitation.invitedEmail,
    hasWorkspaceMembership: Boolean(workspaceMembership),
  };
};

export const acceptProjectInvitation = async (rawToken, userId) => {
  const tokenHash = hashToken(rawToken);
  const operationId = randomUUID();
  try {
    return await withTransaction(async (session) => {
      const now = new Date();
      const invitation = await ProjectInvitation.findOne({
        tokenHash,
        status: "PENDING",
        expiresAt: { $gt: now },
      }).session(session);
      if (!invitation) {
        throw new AppError(404, "Project invitation is invalid, expired or revoked");
      }
      const project = await Project.findById(invitation.projectId).session(session);
      const workspace = await Workspace.findById(invitation.workspaceId).session(session);
      const user = await User.findById(userId)
        .select("email")
        .session(session);
      const workspaceMembership = await WorkspaceMembership.findOne({
        workspaceId: invitation.workspaceId,
        userId,
        membershipStatus: "ACTIVE",
      }).session(session);
      if (
        !project ||
        !workspace ||
        project.workspaceId.toString() !== invitation.workspaceId.toString() ||
        project.status !== "ACTIVE" ||
        workspace.status !== "ACTIVE"
      ) {
        throw new AppError(404, "Project invitation is invalid, expired or revoked");
      }
      if (!user || user.email.trim().toLowerCase() !== invitation.invitedEmail) {
        throw new AppError(403, "Sign in with the email address that received this invitation");
      }
      if (!workspaceMembership) {
        throw new AppError(
          409,
          "Join the workspace before accepting this project invitation",
        );
      }
      await Workspace.updateOne(
        { _id: workspace._id },
        { $inc: { __v: 1 } },
        { session },
      );
      let membership = await ProjectMembership.findOne({
        workspaceId: project.workspaceId,
        projectId: project._id,
        userId,
      }).session(session);
      if (membership?.membershipStatus === "ACTIVE") {
        throw new AppError(409, "You are already an active project member");
      }
      if (membership?.membershipStatus === "SUSPENDED") {
        throw new AppError(409, "A suspended project membership cannot accept an invitation");
      }
      if (membership) {
        membership.roles = invitation.roles;
        membership.membershipStatus = "ACTIVE";
        membership.assignedBy = invitation.invitedBy;
        membership.joinedAt = now;
        membership.removedAt = null;
        await membership.save({ session });
      } else {
        [membership] = await ProjectMembership.create(
          [
            {
              workspaceId: project.workspaceId,
              projectId: project._id,
              userId,
              roles: invitation.roles,
              membershipStatus: "ACTIVE",
              assignedBy: invitation.invitedBy,
              joinedAt: now,
            },
          ],
          { session },
        );
      }
      const accepted = await ProjectInvitation.findOneAndUpdate(
        {
          _id: invitation._id,
          status: "PENDING",
          expiresAt: { $gt: now },
        },
        { $set: { status: "ACCEPTED", acceptedAt: now } },
        { new: true, session },
      );
      if (!accepted) {
        throw new AppError(409, "Project invitation was already accepted or revoked");
      }
      await appendActivity({
        session,
        eventKey: `${operationId}:project-invitation-accepted`,
        workspaceId: project.workspaceId,
        projectId: project._id,
        actorId: userId,
        action: "PROJECT_INVITATION_ACCEPTED",
        entityType: "PROJECT_MEMBER",
        entityId: membership._id,
        description: `Joined project ${project.key} by accepting an invitation.`,
        metadata: { entityKey: project.key },
      });
      return {
        project: serializeProject(project),
        membership: {
          id: membership._id.toString(),
          roles: membership.roles,
          membershipStatus: membership.membershipStatus,
        },
      };
    });
  } catch (error) {
    mapDuplicateError(error, "Project invitation or membership has already been used");
  }
};
