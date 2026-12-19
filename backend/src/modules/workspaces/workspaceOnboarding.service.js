import { createHash, randomBytes } from "node:crypto";
import mongoose from "mongoose";
import AppError from "../auth/appError.js";
import User from "../auth/user.model.js";
import Workspace from "./workspace.model.js";
import WorkspaceInvitation from "./workspaceInvitation.model.js";
import WorkspaceJoinRequest from "./workspaceJoinRequest.model.js";
import WorkspaceMembership from "./workspaceMembership.model.js";
import { getInvitationExpiryMs } from "./workspaceOnboarding.config.js";
import { normalizeEmployeeId } from "./workspace.validation.js";
import {
  normalizeInvitationEmail,
  normalizeJoinCode,
} from "./workspaceOnboarding.validation.js";
import { ensureActiveMemberMembership } from "./workspaceMembership.service.js";
import { createInAppNotification } from "../notifications/notification.service.js";

const JOIN_CODE_RETRIES = 4;

const hashValue = (value) =>
  createHash("sha256").update(value, "utf8").digest("hex");

const makeJoinCode = () => randomBytes(16).toString("hex").toUpperCase();
const makeInvitationToken = () => randomBytes(32).toString("base64url");
const normalizeStatus = (status, expiresAt, now = new Date()) =>
  status === "PENDING" && expiresAt <= now ? "EXPIRED" : status;

const userSummary = (user) =>
  user && typeof user.name === "string"
    ? {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        avatar: user.avatar ?? null,
      }
    : null;

const serializeInvitation = (invitation, now = new Date()) => ({
  id: invitation._id.toString(),
  workspaceId: invitation.workspaceId.toString(),
  invitedEmail: invitation.invitedEmail,
  initialWorkspaceRole: invitation.initialWorkspaceRole,
  status: normalizeStatus(invitation.status, invitation.expiresAt, now),
  invitedBy: userSummary(invitation.invitedBy),
  expiresAt: invitation.expiresAt,
  acceptedAt: invitation.acceptedAt,
  revokedAt: invitation.revokedAt,
  createdAt: invitation.createdAt,
});

const serializeJoinRequest = (request) => {
  const workspace =
    request.workspaceId &&
    typeof request.workspaceId.name === "string" &&
    request.workspaceId._id
      ? request.workspaceId
      : null;
  return {
    id: request._id.toString(),
    workspaceId: workspace
      ? workspace._id.toString()
      : request.workspaceId.toString(),
    ...(workspace
      ? {
          workspace: {
            id: workspace._id.toString(),
            name: workspace.name,
            slug: workspace.slug,
          },
        }
      : {}),
    user: userSummary(request.userId),
    employeeId: request.employeeId,
    status: request.status,
    reviewedBy: userSummary(request.reviewedBy),
    reviewedAt: request.reviewedAt,
    rejectionReason: request.rejectionReason,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
  };
};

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
      throw new AppError(503, "Workspace onboarding requires MongoDB transaction support");
    }
    throw error;
  } finally {
    await session.endSession();
  }
};

const mapDuplicateError = (error, message = "A matching onboarding record already exists") => {
  if (error?.code === 11000) {
    throw new AppError(409, message);
  }
  throw error;
};

const requireActiveWorkspace = (workspace) => {
  if (!workspace || workspace.status !== "ACTIVE") {
    throw new AppError(404, "Workspace is not available");
  }
};

const requireWorkspaceAdmin = async (session, workspaceId, actorUserId) => {
  const membership = await WorkspaceMembership.findOne({
    workspaceId,
    userId: actorUserId,
    membershipStatus: "ACTIVE",
  })
    .select("workspaceRole")
    .session(session);
  if (!["OWNER", "ADMIN"].includes(membership?.workspaceRole)) {
    throw new AppError(403, "Workspace owner or admin permission is required");
  }
  return membership;
};

const lockWorkspace = async (session, workspaceId, select = "") => {
  const workspaceQuery = Workspace.findById(workspaceId);
  if (select) {
    workspaceQuery.select(select);
  }
  const workspace = await workspaceQuery.session(session);
  requireActiveWorkspace(workspace);
  await Workspace.updateOne(
    { _id: workspaceId },
    { $inc: { __v: 1 } },
    { session },
  );
  return workspace;
};

const ensureEmployeeIdAvailable = async (
  session,
  workspaceId,
  userId,
  employeeId,
) => {
  if (!employeeId) {
    return;
  }
  const conflict = await WorkspaceMembership.exists({
    workspaceId,
    employeeId,
    userId: { $ne: userId },
  }).session(session);
  if (conflict) {
    throw new AppError(409, "That employee ID is already used in this workspace");
  }
};

const findWorkspaceByJoinCode = async (code, session) => {
  const query = Workspace.findOne({
    joinCodeHash: hashValue(code),
    joinCodeEnabled: true,
    status: "ACTIVE",
  }).select("+joinCodeHash name slug employeeIdRequired status");
  return session ? query.session(session) : query;
};

const paginate = async ({ Model, filter, page, limit, populate }) => {
  const query = Model.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .skip((page - 1) * limit)
    .limit(limit);
  for (const spec of populate ?? []) {
    query.populate(spec);
  }
  const [records, total] = await Promise.all([
    query.lean(),
    Model.countDocuments(filter),
  ]);
  return {
    records,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const createWorkspaceInvitation = async (
  workspaceId,
  actorUserId,
  invitedEmailInput,
) => {
  const invitedEmail = normalizeInvitationEmail(invitedEmailInput);
  const invitedUser = await User.findOne({ email: invitedEmail }).select("_id");
  const token = makeInvitationToken();
  const tokenHash = hashValue(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + getInvitationExpiryMs());

  try {
    const invitation = await withTransaction(async (session) => {
      const workspace = await lockWorkspace(session, workspaceId);
      await requireWorkspaceAdmin(session, workspace._id, actorUserId);
      if (invitedUser) {
        const activeMembership = await WorkspaceMembership.exists({
          workspaceId,
          userId: invitedUser._id,
          membershipStatus: "ACTIVE",
        }).session(session);
        if (activeMembership) {
          throw new AppError(409, "This user is already an active workspace member");
        }
      }

      await WorkspaceInvitation.updateMany(
        {
          workspaceId,
          invitedEmail,
          status: "PENDING",
          expiresAt: { $lte: now },
        },
        { $set: { status: "EXPIRED" } },
        { session },
      );
      const existing = await WorkspaceInvitation.exists({
        workspaceId,
        invitedEmail,
        status: "PENDING",
        expiresAt: { $gt: now },
      }).session(session);
      if (existing) {
        throw new AppError(409, "A pending invitation already exists for this email");
      }

      const [created] = await WorkspaceInvitation.create(
        [
          {
            workspaceId,
            invitedEmail,
            tokenHash,
            initialWorkspaceRole: "MEMBER",
            status: "PENDING",
            invitedBy: actorUserId,
            expiresAt,
          },
        ],
        { session },
      );
      return created;
    });
    return {
      invitation: serializeInvitation({
        ...invitation.toObject(),
        invitedBy: await User.findById(actorUserId).select("name email avatar"),
      }),
      invitationToken: token,
    };
  } catch (error) {
    mapDuplicateError(error, "A pending invitation already exists for this email");
  }
};

export const listWorkspaceInvitations = async (
  workspaceId,
  { page, limit, status },
) => {
  const now = new Date();
  let filter = { workspaceId };
  if (status === "PENDING") {
    filter = { ...filter, status: "PENDING", expiresAt: { $gt: now } };
  } else if (status === "EXPIRED") {
    filter = {
      ...filter,
      $or: [
        { status: "EXPIRED" },
        { status: "PENDING", expiresAt: { $lte: now } },
      ],
    };
  } else if (status) {
    filter.status = status;
  }

  const result = await paginate({
    Model: WorkspaceInvitation,
    filter,
    page,
    limit,
    populate: [{ path: "invitedBy", select: "name email avatar" }],
  });
  return {
    invitations: result.records.map((record) =>
      serializeInvitation(record, now),
    ),
    pagination: result.pagination,
  };
};

export const revokeWorkspaceInvitation = async (
  workspaceId,
  invitationId,
  actorUserId,
) =>
  withTransaction(async (session) => {
    const workspace = await lockWorkspace(session, workspaceId);
    await requireWorkspaceAdmin(session, workspace._id, actorUserId);
    const invitation = await WorkspaceInvitation.findOne({
      _id: invitationId,
      workspaceId,
    }).session(session);
    if (!invitation) {
      throw new AppError(404, "Workspace invitation not found");
    }
    if (invitation.status !== "PENDING") {
      throw new AppError(409, "Only pending invitations can be revoked");
    }
    const now = new Date();
    if (invitation.expiresAt <= now) {
      invitation.status = "EXPIRED";
      await invitation.save({ session });
      throw new AppError(409, "The invitation has expired");
    }
    invitation.status = "REVOKED";
    invitation.revokedAt = now;
    await invitation.save({ session });
    return serializeInvitation(invitation);
  });

export const acceptWorkspaceInvitation = async (
  rawToken,
  authenticatedUserId,
  employeeIdInput,
) => {
  const token = rawToken;
  const tokenHash = hashValue(token);
  const employeeId = normalizeEmployeeId(employeeIdInput);
  try {
    return await withTransaction(async (session) => {
      const now = new Date();
      const invitation = await WorkspaceInvitation.findOne({
        tokenHash,
        status: "PENDING",
        expiresAt: { $gt: now },
      })
        .select("+tokenHash")
        .session(session);
      if (!invitation) {
        throw new AppError(404, "Invitation is invalid, expired or revoked");
      }

      const workspace = await lockWorkspace(session, invitation.workspaceId);
      const user = await User.findById(authenticatedUserId)
        .select("email")
        .session(session);
      if (!user || user.email.trim().toLowerCase() !== invitation.invitedEmail) {
        throw new AppError(
          403,
          "Sign in with the email address that received this invitation",
        );
      }
      const activeMembership = await WorkspaceMembership.exists({
        workspaceId: workspace._id,
        userId: authenticatedUserId,
        membershipStatus: "ACTIVE",
      }).session(session);
      if (activeMembership) {
        throw new AppError(409, "You are already an active workspace member");
      }
      if (workspace.employeeIdRequired && !employeeId) {
        throw new AppError(400, "An employee ID is required for this workspace");
      }
      await ensureEmployeeIdAvailable(
        session,
        workspace._id,
        authenticatedUserId,
        employeeId,
      );
      const membership = await ensureActiveMemberMembership(session, {
        workspace,
        userId: authenticatedUserId,
        employeeId,
        allowSuspended: true,
      });

      const accepted = await WorkspaceInvitation.findOneAndUpdate(
        {
          _id: invitation._id,
          status: "PENDING",
          expiresAt: { $gt: now },
        },
        { $set: { status: "ACCEPTED", acceptedAt: now } },
        { new: true, session },
      );
      if (!accepted) {
        throw new AppError(409, "Invitation was already accepted or revoked");
      }

      return {
        workspace: {
          id: workspace._id.toString(),
          name: workspace.name,
          slug: workspace.slug,
        },
        membership: {
          id: membership._id.toString(),
          workspaceRole: membership.workspaceRole,
          membershipStatus: membership.membershipStatus,
          employeeId: membership.employeeId,
        },
      };
    });
  } catch (error) {
    mapDuplicateError(error, "Invitation or membership has already been used");
  }
};

export const previewWorkspaceInvitation = async (
  rawToken,
  authenticatedUserId,
) => {
  const tokenHash = hashValue(rawToken);
  const invitation = await WorkspaceInvitation.findOne({
    tokenHash,
    status: "PENDING",
    expiresAt: { $gt: new Date() },
  })
    .select("workspaceId invitedEmail expiresAt")
    .lean();
  if (!invitation) {
    throw new AppError(404, "Invitation is invalid, expired or revoked");
  }

  const [workspace, user] = await Promise.all([
    Workspace.findById(invitation.workspaceId)
      .select("name slug status employeeIdRequired")
      .lean(),
    User.findById(authenticatedUserId).select("email").lean(),
  ]);
  if (!workspace || workspace.status !== "ACTIVE") {
    throw new AppError(404, "Invitation is invalid, expired or revoked");
  }

  return {
    invitation: {
      invitedEmail: invitation.invitedEmail,
      expiresAt: invitation.expiresAt,
    },
    workspace: {
      id: workspace._id.toString(),
      name: workspace.name,
      slug: workspace.slug,
      employeeIdRequired: workspace.employeeIdRequired,
    },
    emailMatches:
      Boolean(user) &&
      user.email.trim().toLowerCase() === invitation.invitedEmail,
  };
};

export const manageWorkspaceJoinCode = async (
  workspaceId,
  actorUserId,
  action,
) => {
  for (let attempt = 0; attempt < JOIN_CODE_RETRIES; attempt += 1) {
    const generatedCode =
      action === "REGENERATE" || action === "ENABLE"
        ? makeJoinCode()
        : null;
    try {
      return await withTransaction(async (session) => {
        const workspace = await lockWorkspace(
          session,
          workspaceId,
          "+joinCodeHash joinCodeEnabled status",
        );
        await requireWorkspaceAdmin(session, workspace._id, actorUserId);

        if (action === "DISABLE") {
          workspace.joinCodeEnabled = false;
        } else if (action === "REGENERATE") {
          workspace.joinCodeHash = hashValue(generatedCode);
          workspace.joinCodeEnabled = true;
        } else {
          if (!workspace.joinCodeHash) {
            workspace.joinCodeHash = hashValue(generatedCode);
          }
          workspace.joinCodeEnabled = true;
        }

        await workspace.save({ session });
        return {
          joinCodeEnabled: workspace.joinCodeEnabled,
          ...(generatedCode &&
          (action === "REGENERATE" || !workspace.joinCodeHash)
            ? { joinCode: generatedCode }
            : action === "ENABLE" &&
                workspace.joinCodeHash === hashValue(generatedCode)
              ? { joinCode: generatedCode }
              : {}),
        };
      });
    } catch (error) {
      if (error?.code === 11000 && attempt < JOIN_CODE_RETRIES - 1) {
        continue;
      }
      mapDuplicateError(error, "Could not generate a unique join code");
    }
  }
  throw new AppError(503, "Could not generate a unique join code");
};

export const validateWorkspaceJoinCode = async (joinCodeInput) => {
  const joinCode = normalizeJoinCode(joinCodeInput);
  const workspace = await findWorkspaceByJoinCode(joinCode);
  if (!workspace) {
    throw new AppError(404, "Join code is invalid or unavailable");
  }
  return {
    workspace: {
      id: workspace._id.toString(),
      name: workspace.name,
      slug: workspace.slug,
      employeeIdRequired: workspace.employeeIdRequired,
    },
  };
};

export const submitWorkspaceJoinRequest = async (
  authenticatedUserId,
  { joinCode: joinCodeInput, employeeId: employeeIdInput },
) => {
  const joinCode = normalizeJoinCode(joinCodeInput);
  const employeeId = normalizeEmployeeId(employeeIdInput);
  try {
    return await withTransaction(async (session) => {
      const workspace = await findWorkspaceByJoinCode(joinCode, session);
      if (!workspace) {
        throw new AppError(404, "Join code is invalid or unavailable");
      }
      await Workspace.updateOne(
        { _id: workspace._id },
        { $inc: { __v: 1 } },
        { session },
      );
      const currentWorkspace = await Workspace.findById(workspace._id)
        .select("status employeeIdRequired joinCodeEnabled")
        .session(session);
      if (
        !currentWorkspace ||
        currentWorkspace.status !== "ACTIVE" ||
        !currentWorkspace.joinCodeEnabled
      ) {
        throw new AppError(404, "Join code is invalid or unavailable");
      }
      if (currentWorkspace.employeeIdRequired && !employeeId) {
        throw new AppError(400, "An employee ID is required for this workspace");
      }

      const activeMembership = await WorkspaceMembership.exists({
        workspaceId: workspace._id,
        userId: authenticatedUserId,
        membershipStatus: "ACTIVE",
      }).session(session);
      if (activeMembership) {
        throw new AppError(409, "You are already an active workspace member");
      }
      await ensureEmployeeIdAvailable(
        session,
        workspace._id,
        authenticatedUserId,
        employeeId,
      );

      const existingRequest = await WorkspaceJoinRequest.exists({
        workspaceId: workspace._id,
        userId: authenticatedUserId,
        status: "PENDING",
      }).session(session);
      if (existingRequest) {
        throw new AppError(409, "You already have a pending request for this workspace");
      }

      const [request] = await WorkspaceJoinRequest.create(
        [
          {
            workspaceId: workspace._id,
            userId: authenticatedUserId,
            employeeId,
            status: "PENDING",
          },
        ],
        { session },
      );
      const workspaceAdmins = await WorkspaceMembership.find({
        workspaceId: workspace._id,
        membershipStatus: "ACTIVE",
        workspaceRole: { $in: ["OWNER", "ADMIN"] },
      })
        .select("userId")
        .session(session)
        .lean();
      await Promise.all(
        workspaceAdmins.map(({ userId }) =>
          createInAppNotification({
            session,
            operationId: request._id.toString(),
            actorId: authenticatedUserId,
            recipientId: userId,
            workspaceId: workspace._id,
            type: "WORKSPACE_JOIN_REQUEST",
            title: "New workspace join request",
            message: "A user requested access. Review pending requests in your workspace.",
            relatedEntityType: "WORKSPACE_JOIN_REQUEST",
            relatedEntityId: request._id,
          }),
        ),
      );
      return {
        request: {
          id: request._id.toString(),
          workspaceId: workspace._id.toString(),
          status: request.status,
          employeeId: request.employeeId,
          createdAt: request.createdAt,
        },
        workspace: {
          id: workspace._id.toString(),
          name: workspace.name,
        },
      };
    });
  } catch (error) {
    mapDuplicateError(error, "A pending request or employee ID already exists");
  }
};

export const listWorkspaceJoinRequests = async (
  workspaceId,
  { page, limit, status },
) => {
  const filter = { workspaceId };
  if (status) {
    filter.status = status;
  }
  const result = await paginate({
    Model: WorkspaceJoinRequest,
    filter,
    page,
    limit,
    populate: [
      { path: "userId", select: "name email avatar" },
      { path: "reviewedBy", select: "name email avatar" },
    ],
  });
  return {
    requests: result.records.map(serializeJoinRequest),
    pagination: result.pagination,
  };
};

export const listMyWorkspaceJoinRequests = async (userId) => {
  const records = await WorkspaceJoinRequest.find({ userId })
    .sort({ createdAt: -1, _id: -1 })
    .populate({ path: "workspaceId", select: "name slug" })
    .select(
      "workspaceId employeeId status reviewedAt rejectionReason createdAt updatedAt",
    )
    .lean();
  return records.map(serializeJoinRequest);
};

export const reviewWorkspaceJoinRequest = async (
  workspaceId,
  requestId,
  actorUserId,
  { action, rejectionReason },
) => {
  return withTransaction(async (session) => {
    const workspace = await lockWorkspace(session, workspaceId);
    await requireWorkspaceAdmin(session, workspace._id, actorUserId);
    const request = await WorkspaceJoinRequest.findOne({
      _id: requestId,
      workspaceId,
      status: "PENDING",
    }).session(session);
    if (!request) {
      throw new AppError(404, "Pending workspace join request not found");
    }
    if (
      action === "APPROVE" &&
      request.userId.toString() === actorUserId.toString()
    ) {
      throw new AppError(403, "You cannot review your own join request");
    }

    const now = new Date();
    if (action === "APPROVE") {
      if (workspace.employeeIdRequired && !request.employeeId) {
        throw new AppError(
          409,
          "The requester must provide an employee ID before approval",
        );
      }
      const activeMembership = await WorkspaceMembership.exists({
        workspaceId,
        userId: request.userId,
        membershipStatus: "ACTIVE",
      }).session(session);
      if (activeMembership) {
        throw new AppError(409, "The requester is already an active workspace member");
      }
      await ensureEmployeeIdAvailable(
        session,
        workspaceId,
        request.userId,
        request.employeeId,
      );
      await ensureActiveMemberMembership(session, {
        workspace,
        userId: request.userId,
        employeeId: request.employeeId,
        allowSuspended: true,
      });
    }

    const nextStatus =
      action === "APPROVE"
        ? "APPROVED"
        : action === "REJECT"
          ? "REJECTED"
          : "CANCELLED";
    const updated = await WorkspaceJoinRequest.findOneAndUpdate(
      { _id: request._id, workspaceId, status: "PENDING" },
      {
        $set: {
          status: nextStatus,
          reviewedBy: actorUserId,
          reviewedAt: now,
          rejectionReason: action === "REJECT" ? rejectionReason : null,
        },
      },
      { new: true, session },
    );
    if (!updated) {
      throw new AppError(409, "The join request has already been reviewed");
    }

    return {
      request: {
        id: updated._id.toString(),
        workspaceId: updated.workspaceId.toString(),
        status: updated.status,
        reviewedBy: updated.reviewedBy.toString(),
        reviewedAt: updated.reviewedAt,
        rejectionReason: updated.rejectionReason,
      },
      ...(action === "APPROVE"
        ? {
            membership: {
              workspaceRole: "MEMBER",
              membershipStatus: "ACTIVE",
            },
          }
        : {}),
    };
  });
};

