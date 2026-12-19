import mongoose from "mongoose";
import AppError from "../auth/appError.js";
import User from "../auth/user.model.js";
import Workspace from "./workspace.model.js";
import WorkspaceMembership from "./workspaceMembership.model.js";
import {
  assertMembershipMutationAllowed,
  roleHasWorkspaceCapability,
  WORKSPACE_CAPABILITIES,
} from "./workspace.permissions.js";
import {
  slugifyWorkspaceName,
  workspaceSlugCandidate,
} from "./workspace.validation.js";
import { ensureActiveMemberMembership } from "./workspaceMembership.service.js";

const SLUG_RETRIES = 12;

const serializeWorkspace = (workspace) => ({
  id: workspace._id.toString(),
  name: workspace.name,
  slug: workspace.slug,
  description: workspace.description,
  ownerId: workspace.ownerId.toString(),
  status: workspace.status,
  employeeIdRequired: workspace.employeeIdRequired,
  joinCodeEnabled: workspace.joinCodeEnabled,
  createdAt: workspace.createdAt,
  updatedAt: workspace.updatedAt,
});

const serializeMembership = (membership) => {
  const user = membership.userId;
  return {
    id: membership._id.toString(),
    workspaceId: membership.workspaceId.toString(),
    user: user && typeof user.name === "string" && user._id
      ? {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          avatar: user.avatar ?? null,
        }
      : undefined,
    employeeId: membership.employeeId,
    workspaceRole: membership.workspaceRole,
    membershipStatus: membership.membershipStatus,
    joinedAt: membership.joinedAt,
    removedAt: membership.removedAt,
  };
};

const isSlugDuplicate = (error) =>
  error?.code === 11000 &&
  (error.keyPattern?.slug ||
    error.keyValue?.slug ||
    error.message?.includes("uniq_workspace_slug"));

const isTransactionUnavailable = (error) =>
  [20, 303].includes(error?.code) ||
  /Transaction numbers are only allowed|transactions are not supported|replica set member or mongos/i.test(
    error?.message ?? "",
  );

const withTransaction = async (operation) => {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(() => operation(session));
  } catch (error) {
    if (isTransactionUnavailable(error)) {
      throw new AppError(
        503,
        "Workspace changes require MongoDB transaction support",
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }
};

const mapDuplicateKey = (error) => {
  if (error?.code !== 11000) {
    throw error;
  }
  if (
  error.keyPattern?.employeeId ||
  error.message?.includes("uniq_workspace_employee_id")
  ) {
    throw new AppError(409, "That employee ID is already used in this workspace");
  }
  if (error.keyPattern?.userId || error.message?.includes("uniq_workspace_membership")) {
    throw new AppError(409, "The user already has a membership in this workspace");
  }
  if (isSlugDuplicate(error)) {
    throw new AppError(409, "A workspace with a matching slug already exists");
  }
  throw new AppError(409, "A record with the provided details already exists");
};

export const createWorkspace = async (userId, input) => {
  if (!(await User.exists({ _id: userId }))) {
    throw new AppError(401, "The authenticated user no longer exists");
  }

  const baseSlug = slugifyWorkspaceName(input.name);
  for (let attempt = 0; attempt < SLUG_RETRIES; attempt += 1) {
    let workspace;
    let ownerMembership;
    const slug = workspaceSlugCandidate(baseSlug, attempt);

    try {
      await withTransaction(async (session) => {
        const [createdWorkspace] = await Workspace.create(
          [
            {
              name: input.name,
              slug,
              description: input.description,
              ownerId: userId,
              status: "ACTIVE",
              employeeIdRequired: input.employeeIdRequired,
            },
          ],
          { session },
        );
        const [createdMembership] = await WorkspaceMembership.create(
          [
            {
              workspaceId: createdWorkspace._id,
              userId,
              employeeId: input.employeeId,
              workspaceRole: "OWNER",
              membershipStatus: "ACTIVE",
            },
          ],
          { session },
        );
        workspace = createdWorkspace;
        ownerMembership = createdMembership;
      });

      return {
        workspace: serializeWorkspace(workspace),
        membership: serializeMembership(ownerMembership),
      };
    } catch (error) {
      if (isSlugDuplicate(error)) {
        continue;
      }
      mapDuplicateKey(error);
    }
  }

  throw new AppError(
    409,
    "Could not reserve a unique workspace slug; choose a different workspace name",
  );
};

export const listWorkspaces = async (userId) => {
  const memberships = await WorkspaceMembership.find({
    userId,
    membershipStatus: "ACTIVE",
  })
    .select("workspaceId workspaceRole employeeId joinedAt")
    .populate({
      path: "workspaceId",
      select:
        "name slug description ownerId status employeeIdRequired joinCodeEnabled createdAt updatedAt",
    })
    .lean();

  return memberships
    .filter((membership) => membership.workspaceId)
    .map((membership) => ({
      ...serializeWorkspace(membership.workspaceId),
      membership: {
        workspaceRole: membership.workspaceRole,
        employeeId: membership.employeeId,
        joinedAt: membership.joinedAt,
      },
    }));
};

export const getWorkspaceDetails = (workspace, membership) => ({
  workspace: serializeWorkspace(workspace),
  membership: {
    id: membership._id.toString(),
    workspaceRole: membership.workspaceRole,
    membershipStatus: membership.membershipStatus,
    employeeId: membership.employeeId,
    joinedAt: membership.joinedAt,
  },
});

export const updateWorkspace = async (
  workspaceId,
  actorUserId,
  input,
) => {
  const original = await Workspace.findById(workspaceId).select("name slug status");
  if (!original) {
    throw new AppError(404, "Workspace not found");
  }
  if (original.status !== "ACTIVE") {
    throw new AppError(409, "Only active workspaces can be updated");
  }

  const baseSlug = input.name
    ? slugifyWorkspaceName(input.name)
    : original.slug;

  for (let attempt = 0; attempt < SLUG_RETRIES; attempt += 1) {
    const update = { ...input };
    if (input.name) {
      update.slug = workspaceSlugCandidate(baseSlug, attempt);
    }
    let updatedWorkspace;

    try {
      await withTransaction(async (session) => {
        const workspace = await Workspace.findById(workspaceId).session(session);
        if (!workspace) {
          throw new AppError(404, "Workspace not found");
        }
        if (workspace.status !== "ACTIVE") {
          throw new AppError(409, "Only active workspaces can be updated");
        }

        const actorMembership = await WorkspaceMembership.findOne({
          workspaceId,
          userId: actorUserId,
          membershipStatus: "ACTIVE",
        }).session(session);
        if (
          !roleHasWorkspaceCapability(
            actorMembership?.workspaceRole,
            WORKSPACE_CAPABILITIES.UPDATE_SETTINGS,
          )
        ) {
          throw new AppError(403, "You cannot update workspace settings");
        }

        await Workspace.updateOne(
          { _id: workspaceId },
          { $inc: { __v: 1 } },
          { session },
        );

        if (
          input.employeeIdRequired === true &&
          workspace.employeeIdRequired !== true
        ) {
          const membersMissingEmployeeId =
            await WorkspaceMembership.countDocuments({
              workspaceId,
              membershipStatus: "ACTIVE",
              $or: [{ employeeId: null }, { employeeId: { $exists: false } }],
            }).session(session);
          if (membersMissingEmployeeId > 0) {
            throw new AppError(
              409,
              "Add employee IDs for all active members before requiring them",
            );
          }
        }

        updatedWorkspace = await Workspace.findByIdAndUpdate(
          workspaceId,
          { $set: update },
          { new: true, runValidators: true, session },
        );
      });

      return serializeWorkspace(updatedWorkspace);
    } catch (error) {
      if (input.name && isSlugDuplicate(error)) {
        continue;
      }
      mapDuplicateKey(error);
    }
  }

  throw new AppError(409, "Could not reserve a unique workspace slug");
};

export const listWorkspaceMembers = async (workspaceId, { page, limit }) => {
  const filter = { workspaceId };
  const [memberships, total] = await Promise.all([
    WorkspaceMembership.find(filter)
      .select(
        "workspaceId userId employeeId workspaceRole membershipStatus joinedAt removedAt",
      )
      .populate({ path: "userId", select: "name email avatar" })
      .sort({ joinedAt: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    WorkspaceMembership.countDocuments(filter),
  ]);

  return {
    members: memberships
      .filter((membership) => membership.userId)
      .map(serializeMembership),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const updateWorkspaceMembership = async (
  workspaceId,
  membershipId,
  actorUserId,
  input,
) => {
  let updatedMembershipId;
  try {
    await withTransaction(async (session) => {
      const workspace = await Workspace.findById(workspaceId).session(session);
      if (!workspace) {
        throw new AppError(404, "Workspace not found");
      }
      if (workspace.status !== "ACTIVE") {
        throw new AppError(409, "Only active workspaces allow membership changes");
      }

      await Workspace.updateOne(
        { _id: workspaceId },
        { $inc: { __v: 1 } },
        { session },
      );

      const actorMembership = await WorkspaceMembership.findOne({
        workspaceId,
        userId: actorUserId,
        membershipStatus: "ACTIVE",
      }).session(session);
      const actorRole = actorMembership?.workspaceRole;
      if (
        !roleHasWorkspaceCapability(
          actorRole,
          WORKSPACE_CAPABILITIES.MANAGE_MEMBERS,
        )
      ) {
        throw new AppError(403, "You cannot manage workspace memberships");
      }

      const target = await WorkspaceMembership.findOne({
        _id: membershipId,
        workspaceId,
      }).session(session);
      if (!target) {
        throw new AppError(404, "Workspace membership not found");
      }
      if (
        workspace.employeeIdRequired &&
        Object.hasOwn(input, "employeeId") &&
        input.employeeId === null
      ) {
        throw new AppError(400, "An employee ID is required for this workspace");
      }
      if (target.membershipStatus === "REMOVED" && Object.hasOwn(input, "employeeId")) {
        throw new AppError(409, "Removed membership details are preserved");
      }

      const activeAdminCount = await WorkspaceMembership.countDocuments({
        workspaceId,
        workspaceRole: "ADMIN",
        membershipStatus: "ACTIVE",
      }).session(session);
      assertMembershipMutationAllowed({
        actorRole,
        actorUserId,
        targetRole: target.workspaceRole,
        targetStatus: target.membershipStatus,
        targetUserId: target.userId,
        activeAdminCount,
        update: input,
      });

      const update = { ...input };
      if (input.membershipStatus === "REMOVED") {
        update.removedAt = new Date();
      }

      const updated = await WorkspaceMembership.findOneAndUpdate(
        { _id: membershipId, workspaceId },
        { $set: update },
        { new: true, runValidators: true, session },
      );
      updatedMembershipId = updated._id;
    });
  } catch (error) {
    mapDuplicateKey(error);
  }

  const membership = await WorkspaceMembership.findOne({
    _id: updatedMembershipId,
    workspaceId,
  })
    .select(
      "workspaceId userId employeeId workspaceRole membershipStatus joinedAt removedAt",
    )
    .populate({ path: "userId", select: "name email avatar" })
    .lean();

  if (!membership) {
    throw new AppError(404, "Workspace membership not found");
  }
  return serializeMembership(membership);
};

export const createOrRejoinWorkspaceMembership = async ({
  workspaceId,
  userId,
  employeeId = null,
}) => {
  try {
    return await withTransaction(async (session) => {
      const workspace = await Workspace.findById(workspaceId).session(session);
      return ensureActiveMemberMembership(session, {
        workspace,
        userId,
        employeeId,
      });
    });
  } catch (error) {
    mapDuplicateKey(error);
  }
};
