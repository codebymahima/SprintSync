import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import AppError from "../auth/appError.js";
import { appendActivity } from "../activity/activityLog.service.js";
import Project from "../projects/project.model.js";
import {
  PROJECT_CAPABILITIES,
  rolesHaveProjectCapability,
} from "../projects/project.permissions.js";
import ProjectMembership from "../projects/projectMembership.model.js";
import Workspace from "../workspaces/workspace.model.js";
import WorkspaceMembership from "../workspaces/workspaceMembership.model.js";
import Meeting from "./meeting.model.js";
import MeetingUpdate from "./meetingUpdate.model.js";

const applySession = (query, session) =>
  session ? query.session(session) : query;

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
      throw new AppError(503, "Meeting changes require MongoDB transaction support");
    }
    throw error;
  } finally {
    await session.endSession();
  }
};

const serializeMeeting = (meeting, myUpdateStatus = "NOT_SUBMITTED") => ({
  id: meeting._id.toString(),
  projectId: meeting.projectId.toString(),
  title: meeting.title,
  description: meeting.description,
  scheduledAt: meeting.scheduledAt,
  createdBy:
    meeting.createdBy?._id
      ? meeting.createdBy._id.toString()
      : meeting.createdBy.toString(),
  status: meeting.status,
  myUpdateStatus,
  createdAt: meeting.createdAt,
  updatedAt: meeting.updatedAt,
});

const serializeMeetingUpdate = (update) => ({
  id: update._id.toString(),
  meetingId: update.meetingId.toString(),
  projectId: update.projectId.toString(),
  userId:
    update.userId?._id
      ? update.userId._id.toString()
      : update.userId?.toString() ?? null,
  user:
    update.userId && typeof update.userId.name === "string"
      ? {
          id: update.userId._id.toString(),
          name: update.userId.name,
          email: update.userId.email,
          avatar: update.userId.avatar ?? null,
        }
      : null,
  yesterday: update.yesterday,
  today: update.today,
  blockers: update.blockers,
  createdAt: update.createdAt,
  updatedAt: update.updatedAt,
});

const loadProjectContext = async (projectId, userId, session) => {
  const project = await applySession(Project.findById(projectId), session);
  if (!project) {
    throw new AppError(404, "Project not found");
  }
  const workspace = await applySession(
    Workspace.findById(project.workspaceId),
    session,
  );
  const workspaceMembership = await applySession(
    WorkspaceMembership.findOne({
      workspaceId: project.workspaceId,
      userId,
      membershipStatus: "ACTIVE",
    }).select("_id workspaceRole"),
    session,
  );
  if (!workspace || !workspaceMembership) {
    throw new AppError(404, "Project not found");
  }
  const projectMembership = await applySession(
    ProjectMembership.findOne({
      workspaceId: project.workspaceId,
      projectId: project._id,
      userId,
      membershipStatus: "ACTIVE",
    }).select("roles"),
    session,
  );
  if (!projectMembership) {
    throw new AppError(403, "You do not have access to this project's meetings");
  }
  return { project, workspace, projectMembership };
};

const assertCapability = (context, capability) => {
  if (
    !rolesHaveProjectCapability(context.projectMembership.roles, capability)
  ) {
    throw new AppError(403, "You do not have permission for this meeting action");
  }
};

const assertWritable = ({ project, workspace }) => {
  if (workspace.status !== "ACTIVE") {
    throw new AppError(409, "Workspace is read-only");
  }
  if (project.status !== "ACTIVE") {
    throw new AppError(409, "Archived projects are read-only");
  }
};

const lockProjectForMutation = async (session, projectId) => {
  const project = await Project.findById(projectId).session(session);
  if (!project) {
    throw new AppError(404, "Project not found");
  }
  if (project.status !== "ACTIVE") {
    throw new AppError(409, "Archived projects are read-only");
  }
  const workspaceLock = await Workspace.updateOne(
    { _id: project.workspaceId, status: "ACTIVE" },
    { $inc: { __v: 1 } },
    { session },
  );
  if (workspaceLock.matchedCount !== 1) {
    throw new AppError(409, "Workspace is read-only");
  }
  const projectLock = await Project.updateOne(
    {
      _id: project._id,
      workspaceId: project.workspaceId,
      status: "ACTIVE",
    },
    { $inc: { __v: 1 } },
    { session },
  );
  if (projectLock.matchedCount !== 1) {
    throw new AppError(409, "Project is read-only");
  }
  return project;
};

const findMeeting = async (meetingId, session) => {
  const meeting = await applySession(Meeting.findById(meetingId), session);
  if (!meeting) {
    throw new AppError(404, "Meeting not found");
  }
  return meeting;
};

const authorizeMeeting = async (
  meeting,
  userId,
  capability = PROJECT_CAPABILITIES.VIEW,
  session,
) => {
  const context = await loadProjectContext(meeting.projectId, userId, session);
  assertCapability(context, capability);
  return context;
};

const findAuthorizedMeeting = async (meetingId, userId, capability) => {
  const initialMeeting = await findMeeting(meetingId);
  const context = await loadProjectContext(initialMeeting.projectId, userId);
  assertCapability(context, capability);
  const meeting = await Meeting.findOne({
    _id: initialMeeting._id,
    projectId: context.project._id,
  });
  if (!meeting) {
    throw new AppError(404, "Meeting not found");
  }
  return { meeting, context };
};

const requireScheduled = (meeting) => {
  if (meeting.status !== "SCHEDULED") {
    throw new AppError(409, "Only scheduled meetings can be changed");
  }
};

const loadMyUpdate = (meeting, projectId, userId, session) =>
  applySession(
    MeetingUpdate.findOne({
      meetingId: meeting._id,
      projectId,
      userId,
    }),
    session,
  );

const listMemberSubmissionStatus = async (meeting, context) => {
  const memberships = await ProjectMembership.find({
    workspaceId: context.project.workspaceId,
    projectId: context.project._id,
    membershipStatus: "ACTIVE",
  })
    .select("userId")
    .populate({ path: "userId", select: "name email" })
    .lean();
  const activeWorkspaceUsers = await WorkspaceMembership.distinct("userId", {
    workspaceId: context.project.workspaceId,
    membershipStatus: "ACTIVE",
    userId: { $in: memberships.map((membership) => membership.userId?._id).filter(Boolean) },
  });
  const activeUserIds = new Set(activeWorkspaceUsers.map((userId) => userId.toString()));
  const submittedUserIds = await MeetingUpdate.distinct("userId", {
    projectId: context.project._id,
    meetingId: meeting._id,
  });
  const submitted = new Set(submittedUserIds.map((userId) => userId.toString()));
  return memberships
    .filter((membership) => {
      const user = membership.userId;
      return user?._id && activeUserIds.has(user._id.toString());
    })
    .map((membership) => ({
      user: {
        id: membership.userId._id.toString(),
        name: membership.userId.name,
        email: membership.userId.email,
      },
      submitted: submitted.has(membership.userId._id.toString()),
    }));
};

export const createMeeting = async (projectId, actorId, input) => {
  const operationId = randomUUID();
  return withTransaction(async (session) => {
    await lockProjectForMutation(session, projectId);
    const context = await loadProjectContext(projectId, actorId, session);
    assertCapability(context, PROJECT_CAPABILITIES.MANAGE_MEETINGS);
    assertWritable(context);
    const [meeting] = await Meeting.create(
      [
        {
          ...input,
          projectId: context.project._id,
          createdBy: actorId,
          status: "SCHEDULED",
        },
      ],
      { session },
    );
    await appendActivity({
      session,
      eventKey: `${operationId}:meeting-created`,
      workspaceId: context.project.workspaceId,
      projectId: context.project._id,
      actorId,
      action: "MEETING_CREATED",
      entityType: "MEETING",
      entityId: meeting._id,
      description: "Scheduled a project meeting.",
    });
    return { meeting: serializeMeeting(meeting) };
  });
};

export const listProjectMeetings = async (
  projectId,
  userId,
  { page, limit, status },
) => {
  const context = await loadProjectContext(projectId, userId);
  assertCapability(context, PROJECT_CAPABILITIES.VIEW);
  const query = { projectId: context.project._id };
  if (status) {
    query.status = status;
  }
  const [meetings, total] = await Promise.all([
    Meeting.find(query)
      .sort({ scheduledAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Meeting.countDocuments(query),
  ]);
  const meetingIds = meetings.map((meeting) => meeting._id);
  const submittedMeetings = meetingIds.length
    ? await MeetingUpdate.distinct("meetingId", {
        projectId: context.project._id,
        meetingId: { $in: meetingIds },
        userId,
      })
    : [];
  const submitted = new Set(
    submittedMeetings.map((meetingId) => meetingId.toString()),
  );
  return {
    meetings: meetings.map((meeting) =>
      serializeMeeting(
        meeting,
        submitted.has(meeting._id.toString()) ? "SUBMITTED" : "NOT_SUBMITTED",
      ),
    ),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getMeeting = async (meetingId, userId) => {
  const { meeting, context } = await findAuthorizedMeeting(
    meetingId,
    userId,
    PROJECT_CAPABILITIES.VIEW,
  );
  const myUpdate = await loadMyUpdate(
    meeting,
    context.project._id,
    userId,
  ).select("_id");
  return {
    meeting: serializeMeeting(meeting, myUpdate ? "SUBMITTED" : "NOT_SUBMITTED"),
  };
};

export const updateMeeting = async (meetingId, actorId, input) => {
  const operationId = randomUUID();
  return withTransaction(async (session) => {
    const initialMeeting = await findMeeting(meetingId, session);
    await lockProjectForMutation(session, initialMeeting.projectId);
    const context = await authorizeMeeting(
      initialMeeting,
      actorId,
      PROJECT_CAPABILITIES.MANAGE_MEETINGS,
      session,
    );
    assertWritable(context);
    const meeting = await Meeting.findOne({
      _id: initialMeeting._id,
      projectId: context.project._id,
    }).session(session);
    if (!meeting) {
      throw new AppError(404, "Meeting not found");
    }
    requireScheduled(meeting);
    const changedFields = Object.keys(input).filter((field) =>
      field === "scheduledAt"
        ? meeting.scheduledAt.getTime() !== input.scheduledAt.getTime()
        : meeting[field] !== input[field],
    );
    if (changedFields.length === 0) {
      return { meeting: serializeMeeting(meeting) };
    }
    meeting.set(input);
    await meeting.save({ session });
    await appendActivity({
      session,
      eventKey: `${operationId}:meeting-updated`,
      workspaceId: context.project.workspaceId,
      projectId: context.project._id,
      actorId,
      action: "MEETING_UPDATED",
      entityType: "MEETING",
      entityId: meeting._id,
      description: "Updated a project meeting.",
      metadata: { changedFields },
    });
    return { meeting: serializeMeeting(meeting) };
  });
};

const transitionMeeting = async (meetingId, actorId, action) => {
  const operationId = randomUUID();
  return withTransaction(async (session) => {
    const initialMeeting = await findMeeting(meetingId, session);
    await lockProjectForMutation(session, initialMeeting.projectId);
    const context = await authorizeMeeting(
      initialMeeting,
      actorId,
      PROJECT_CAPABILITIES.MANAGE_MEETINGS,
      session,
    );
    assertWritable(context);
    const meeting = await Meeting.findOne({
      _id: initialMeeting._id,
      projectId: context.project._id,
    }).session(session);
    if (!meeting) {
      throw new AppError(404, "Meeting not found");
    }
    requireScheduled(meeting);
    meeting.status = action === "complete" ? "COMPLETED" : "CANCELLED";
    await meeting.save({ session });
    await appendActivity({
      session,
      eventKey: `${operationId}:meeting-${action}`,
      workspaceId: context.project.workspaceId,
      projectId: context.project._id,
      actorId,
      action: action === "complete" ? "MEETING_COMPLETED" : "MEETING_CANCELLED",
      entityType: "MEETING",
      entityId: meeting._id,
      description:
        action === "complete"
          ? "Completed a project meeting."
          : "Cancelled a project meeting.",
      metadata: {
        previousStatus: "SCHEDULED",
        newStatus: meeting.status,
      },
    });
    return { meeting: serializeMeeting(meeting) };
  });
};

export const completeMeeting = (meetingId, actorId) =>
  transitionMeeting(meetingId, actorId, "complete");

export const cancelMeeting = (meetingId, actorId) =>
  transitionMeeting(meetingId, actorId, "cancel");

export const createMyMeetingUpdate = async (meetingId, actorId, input) => {
  const operationId = randomUUID();
  try {
    return await withTransaction(async (session) => {
      const initialMeeting = await findMeeting(meetingId, session);
      await lockProjectForMutation(session, initialMeeting.projectId);
      const context = await authorizeMeeting(
        initialMeeting,
        actorId,
        PROJECT_CAPABILITIES.VIEW,
        session,
      );
      assertWritable(context);
      const meeting = await Meeting.findOne({
        _id: initialMeeting._id,
        projectId: context.project._id,
      }).session(session);
      if (!meeting) {
        throw new AppError(404, "Meeting not found");
      }
      requireScheduled(meeting);
      const existing = await loadMyUpdate(
        meeting,
        context.project._id,
        actorId,
        session,
      );
      if (existing) {
        throw new AppError(
          409,
          "A standup update already exists; use the update endpoint to edit it",
        );
      }
      const [update] = await MeetingUpdate.create(
        [
          {
            ...input,
            meetingId: meeting._id,
            projectId: context.project._id,
            userId: actorId,
          },
        ],
        { session },
      );
      await appendActivity({
        session,
        eventKey: `${operationId}:standup-submitted`,
        workspaceId: context.project.workspaceId,
        projectId: context.project._id,
        actorId,
        action: "MEETING_UPDATE_SUBMITTED",
        entityType: "MEETING_UPDATE",
        entityId: update._id,
        description: "Submitted a standup update.",
        metadata: { relatedEntityId: meeting._id },
      });
      return {
        update: serializeMeetingUpdate(update),
        submissionStatus: "SUBMITTED",
      };
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError(
        409,
        "A standup update already exists; use the update endpoint to edit it",
      );
    }
    throw error;
  }
};

export const listMeetingUpdates = async (
  meetingId,
  userId,
  { page, limit },
) => {
  const { meeting, context } = await findAuthorizedMeeting(
    meetingId,
    userId,
    PROJECT_CAPABILITIES.VIEW_MEETING_UPDATES,
  );
  const query = {
    projectId: context.project._id,
    meetingId: meeting._id,
  };
  const [updates, total, memberStatuses] = await Promise.all([
    MeetingUpdate.find(query)
      .sort({ createdAt: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate({ path: "userId", select: "name email avatar" })
      .lean(),
    MeetingUpdate.countDocuments(query),
    listMemberSubmissionStatus(meeting, context),
  ]);
  return {
    updates: updates.map(serializeMeetingUpdate),
    memberStatuses,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getMyMeetingUpdate = async (meetingId, userId) => {
  const { meeting, context } = await findAuthorizedMeeting(
    meetingId,
    userId,
    PROJECT_CAPABILITIES.VIEW,
  );
  const update = await loadMyUpdate(meeting, context.project._id, userId);
  return {
    update: update ? serializeMeetingUpdate(update) : null,
    submissionStatus: update ? "SUBMITTED" : "NOT_SUBMITTED",
  };
};

export const updateMyMeetingUpdate = async (meetingId, actorId, input) => {
  const operationId = randomUUID();
  return withTransaction(async (session) => {
    const initialMeeting = await findMeeting(meetingId, session);
    await lockProjectForMutation(session, initialMeeting.projectId);
    const context = await authorizeMeeting(
      initialMeeting,
      actorId,
      PROJECT_CAPABILITIES.VIEW,
      session,
    );
    assertWritable(context);
    const meeting = await Meeting.findOne({
      _id: initialMeeting._id,
      projectId: context.project._id,
    }).session(session);
    if (!meeting) {
      throw new AppError(404, "Meeting not found");
    }
    requireScheduled(meeting);
    const update = await loadMyUpdate(
      meeting,
      context.project._id,
      actorId,
      session,
    );
    if (!update) {
      throw new AppError(404, "Your standup update was not found");
    }
    const changedFields = Object.keys(input).filter(
      (field) => update[field] !== input[field],
    );
    if (changedFields.length > 0) {
      update.set(input);
      await update.save({ session });
      await appendActivity({
        session,
        eventKey: `${operationId}:standup-edited`,
        workspaceId: context.project.workspaceId,
        projectId: context.project._id,
        actorId,
        action: "MEETING_UPDATE_EDITED",
        entityType: "MEETING_UPDATE",
        entityId: update._id,
        description: "Edited a standup update.",
        metadata: { relatedEntityId: meeting._id },
      });
    }
    return {
      update: serializeMeetingUpdate(update),
      submissionStatus: "SUBMITTED",
    };
  });
};
