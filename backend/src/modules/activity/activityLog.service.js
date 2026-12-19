import AppError from "../auth/appError.js";
import Project from "../projects/project.model.js";
import {
  PROJECT_CAPABILITIES,
  rolesHaveProjectCapability,
} from "../projects/project.permissions.js";
import ProjectMembership from "../projects/projectMembership.model.js";
import Workspace from "../workspaces/workspace.model.js";
import WorkspaceMembership from "../workspaces/workspaceMembership.model.js";
import ActivityLog from "./activityLog.model.js";

const safeMetadata = (metadata = {}) => {
  const result = {};
  for (const key of ["entityKey", "previousStatus", "newStatus"]) {
    if (typeof metadata[key] === "string") {
      result[key] = metadata[key].slice(0, key === "entityKey" ? 80 : 40);
    }
  }
  if (Array.isArray(metadata.changedFields)) {
    result.changedFields = metadata.changedFields
      .filter((field) => typeof field === "string")
      .map((field) => field.slice(0, 40))
      .slice(0, 20);
  }
  if (metadata.relatedEntityId) {
    result.relatedEntityId = metadata.relatedEntityId;
  }
  return result;
};

export const appendActivity = async ({
  session,
  eventKey,
  workspaceId,
  projectId,
  actorId,
  action,
  entityType,
  entityId,
  description,
  metadata,
}) => {
  if (!session) {
    throw new Error("Activity records must be written in the business transaction");
  }
  const [activity] = await ActivityLog.create(
    [
      {
        eventKey,
        workspaceId,
        projectId,
        actorId,
        action,
        entityType,
        entityId,
        description,
        metadata: safeMetadata(metadata),
      },
    ],
    { session },
  );
  return activity;
};

const serializeActivity = (activity) => {
  const actorId = activity.actorId?._id ?? activity.actorId;
  return {
    id: activity._id.toString(),
    workspaceId: activity.workspaceId.toString(),
    projectId: activity.projectId.toString(),
    actorId: actorId?.toString() ?? null,
    actor:
      activity.actorId && typeof activity.actorId.name === "string"
        ? {
            id: activity.actorId._id.toString(),
            name: activity.actorId.name,
            avatar: activity.actorId.avatar ?? null,
          }
        : null,
    action: activity.action,
    entityType: activity.entityType,
    entityId: activity.entityId.toString(),
    description: activity.description,
    metadata: {
      ...activity.metadata,
      relatedEntityId: activity.metadata?.relatedEntityId?.toString?.() ?? null,
    },
    createdAt: activity.createdAt,
  };
};

export const listProjectActivities = async (
  projectId,
  userId,
  { page, limit, entityType, action },
) => {
  const project = await Project.findById(projectId).select(
    "_id workspaceId status",
  );
  if (!project) {
    throw new AppError(404, "Project not found");
  }
  const [workspace, workspaceMembership, projectMembership] = await Promise.all([
    Workspace.findById(project.workspaceId).select("_id"),
    WorkspaceMembership.findOne({
      workspaceId: project.workspaceId,
      userId,
      membershipStatus: "ACTIVE",
    }).select("_id"),
    ProjectMembership.findOne({
      workspaceId: project.workspaceId,
      projectId: project._id,
      userId,
      membershipStatus: "ACTIVE",
    }).select("roles"),
  ]);
  if (!workspace || !workspaceMembership) {
    throw new AppError(404, "Project not found");
  }
  if (
    !projectMembership ||
    !rolesHaveProjectCapability(projectMembership.roles, PROJECT_CAPABILITIES.VIEW)
  ) {
    throw new AppError(403, "You do not have access to this project's activity");
  }

  const canViewStandupActivity = rolesHaveProjectCapability(
    projectMembership.roles,
    PROJECT_CAPABILITIES.VIEW_MEETING_UPDATES,
  );
  if (entityType === "MEETING_UPDATE" && !canViewStandupActivity) {
    throw new AppError(403, "You do not have permission to view standup activity");
  }
  const filter = {
    workspaceId: project.workspaceId,
    projectId: project._id,
  };
  if (entityType) {
    filter.entityType = entityType;
  } else if (!canViewStandupActivity) {
    filter.entityType = { $ne: "MEETING_UPDATE" };
  }
  if (action) {
    filter.action = action;
  }

  const [activities, total] = await Promise.all([
    ActivityLog.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate({ path: "actorId", select: "name avatar" })
      .lean(),
    ActivityLog.countDocuments(filter),
  ]);
  return {
    activities: activities.map(serializeActivity),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};
