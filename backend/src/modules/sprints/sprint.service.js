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
import Task from "../tasks/task.model.js";
import Workspace from "../workspaces/workspace.model.js";
import WorkspaceMembership from "../workspaces/workspaceMembership.model.js";
import Sprint from "./sprint.model.js";

const BACKLOG_ORDER_GAP = 1024;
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
      throw new AppError(503, "Sprint changes require MongoDB transaction support");
    }
    throw error;
  } finally {
    await session.endSession();
  }
};

const serializePerson = (value) => {
  if (!value) {
    return null;
  }
  if (typeof value.name !== "string") {
    return value.toString();
  }
  return {
    id: value._id.toString(),
    name: value.name,
    email: value.email,
    avatar: value.avatar ?? null,
  };
};

const serializeTask = (task) => ({
  id: task._id.toString(),
  projectId: task.projectId.toString(),
  sprintId: task.sprintId?.toString() ?? null,
  taskKey: task.taskKey,
  title: task.title,
  description: task.description,
  type: task.type,
  priority: task.priority,
  status: task.status,
  storyPoints: task.storyPoints,
  assigneeId:
    task.assigneeId?._id
      ? task.assigneeId._id.toString()
      : task.assigneeId?.toString() ?? null,
  assignee: serializePerson(task.assigneeId),
  reporterId:
    task.reporterId?._id
      ? task.reporterId._id.toString()
      : task.reporterId?.toString() ?? null,
  reporter: serializePerson(task.reporterId),
  dueDate: task.dueDate,
  acceptanceCriteria: task.acceptanceCriteria,
  backlogOrder: task.backlogOrder,
  createdAt: task.createdAt,
  updatedAt: task.updatedAt,
});

const serializeSprint = (sprint) => ({
  id: sprint._id.toString(),
  projectId: sprint.projectId.toString(),
  name: sprint.name,
  goal: sprint.goal,
  startDate: sprint.startDate,
  endDate: sprint.endDate,
  status: sprint.status,
  createdBy:
    sprint.createdBy?._id
      ? sprint.createdBy._id.toString()
      : sprint.createdBy.toString(),
  startedAt: sprint.startedAt,
  completedAt: sprint.completedAt,
  createdAt: sprint.createdAt,
  updatedAt: sprint.updatedAt,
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
    throw new AppError(403, "You do not have access to this project's sprints");
  }
  return { project, workspace, projectMembership };
};

const assertCapability = (context, capability) => {
  if (
    !rolesHaveProjectCapability(context.projectMembership.roles, capability)
  ) {
    throw new AppError(403, "You do not have permission for this sprint action");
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

const findSprint = async (sprintId, session) => {
  const sprint = await applySession(Sprint.findById(sprintId), session);
  if (!sprint) {
    throw new AppError(404, "Sprint not found");
  }
  return sprint;
};

const authorizeSprint = async (
  sprint,
  userId,
  capability = PROJECT_CAPABILITIES.VIEW,
  session,
) => {
  const context = await loadProjectContext(sprint.projectId, userId, session);
  assertCapability(context, capability);
  return context;
};

const requirePlanned = (sprint) => {
  if (sprint.status !== "PLANNED") {
    throw new AppError(409, "Only planned sprints can change their task scope");
  }
};

const getSprintProgress = async (sprint, session) => {
  let aggregation = Task.aggregate([
    {
      $match: {
        projectId: sprint.projectId,
        sprintId: sprint._id,
      },
    },
    {
      $group: {
        _id: null,
        totalTasks: { $sum: 1 },
        completedTasks: {
          $sum: { $cond: [{ $eq: ["$status", "DONE"] }, 1, 0] },
        },
        totalStoryPoints: {
          $sum: { $ifNull: ["$storyPoints", 0] },
        },
        completedStoryPoints: {
          $sum: {
            $cond: [
              { $eq: ["$status", "DONE"] },
              { $ifNull: ["$storyPoints", 0] },
              0,
            ],
          },
        },
      },
    },
  ]);
  if (session) {
    aggregation = aggregation.session(session);
  }
  const [totals] = await aggregation.exec();
  const totalTasks = totals?.totalTasks ?? 0;
  const completedTasks = totals?.completedTasks ?? 0;
  const totalStoryPoints = totals?.totalStoryPoints ?? 0;
  const completedStoryPoints = totals?.completedStoryPoints ?? 0;
  return {
    totalTasks,
    completedTasks,
    incompleteTasks: totalTasks - completedTasks,
    totalStoryPoints,
    completedStoryPoints,
    remainingStoryPoints: totalStoryPoints - completedStoryPoints,
  };
};

const reindexBacklog = async (projectId, session) => {
  const backlog = await Task.find({ projectId, sprintId: null })
    .sort({ backlogOrder: 1, _id: 1 })
    .select("_id")
    .session(session);
  if ((backlog.length + 1) * BACKLOG_ORDER_GAP > Number.MAX_SAFE_INTEGER) {
    throw new AppError(409, "Backlog ordering capacity has been exceeded");
  }
  if (backlog.length > 0) {
    await Task.bulkWrite(
      backlog.map((task, index) => ({
        updateOne: {
          filter: { _id: task._id, projectId, sprintId: null },
          update: { $set: { backlogOrder: (index + 1) * BACKLOG_ORDER_GAP } },
        },
      })),
      { session },
    );
  }
  return backlog.length * BACKLOG_ORDER_GAP;
};

const returnTasksToBacklog = async (tasks, projectId, sprintId, session) => {
  if (tasks.length === 0) {
    return [];
  }
  const sortedTasks = [...tasks].sort(
    (left, right) =>
      left.backlogOrder - right.backlogOrder ||
      left._id.toString().localeCompare(right._id.toString()),
  );
  const lastBacklogTask = await Task.findOne({ projectId, sprintId: null })
    .sort({ backlogOrder: -1, _id: -1 })
    .select("backlogOrder")
    .session(session);
  let lastOrder = lastBacklogTask?.backlogOrder ?? 0;
  if (
    !Number.isSafeInteger(lastOrder + sortedTasks.length * BACKLOG_ORDER_GAP)
  ) {
    lastOrder = await reindexBacklog(projectId, session);
  }
  if (
    !Number.isSafeInteger(lastOrder + sortedTasks.length * BACKLOG_ORDER_GAP)
  ) {
    throw new AppError(409, "Backlog ordering capacity has been exceeded");
  }
  const result = await Task.bulkWrite(
    sortedTasks.map((task, index) => ({
      updateOne: {
        filter: {
          _id: task._id,
          projectId,
          sprintId,
        },
        update: {
          $set: {
            sprintId: null,
            backlogOrder: lastOrder + (index + 1) * BACKLOG_ORDER_GAP,
          },
        },
      },
    })),
    { session },
  );
  if (result.modifiedCount !== sortedTasks.length) {
    throw new AppError(409, "Sprint tasks changed while updating their scope");
  }
  return sortedTasks.map((task) => task.taskKey);
};

const getTaskSelection = (taskIds, projectId, sprintId, session) =>
  Task.find({
    _id: { $in: taskIds },
    projectId,
    sprintId,
  })
    .select("_id taskKey status storyPoints backlogOrder")
    .session(session);

const requireAllTasks = (tasks, taskIds) => {
  if (tasks.length !== taskIds.length) {
    throw new AppError(
      409,
      "Every task must belong to the requested project and source scope",
    );
  }
};

export const createSprint = async (projectId, actorId, input) => {
  const operationId = randomUUID();
  return withTransaction(async (session) => {
    await lockProjectForMutation(session, projectId);
    const context = await loadProjectContext(projectId, actorId, session);
    assertCapability(context, PROJECT_CAPABILITIES.MANAGE_SPRINTS);
    assertWritable(context);
    const [sprint] = await Sprint.create(
      [
        {
          ...input,
          projectId: context.project._id,
          status: "PLANNED",
          createdBy: actorId,
        },
      ],
      { session },
    );
    await appendActivity({
      session,
      eventKey: `${operationId}:sprint-created`,
      workspaceId: context.project.workspaceId,
      projectId: context.project._id,
      actorId,
      action: "SPRINT_CREATED",
      entityType: "SPRINT",
      entityId: sprint._id,
      description: "Created a sprint.",
    });
    return { sprint: serializeSprint(sprint) };
  });
};

export const listProjectSprints = async (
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
  const [sprints, total] = await Promise.all([
    Sprint.find(query)
      .sort({ startDate: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Sprint.countDocuments(query),
  ]);
  return {
    sprints: sprints.map(serializeSprint),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getSprint = async (sprintId, userId) => {
  const sprint = await findSprint(sprintId);
  await authorizeSprint(sprint, userId);
  return {
    sprint: serializeSprint(sprint),
    progress: await getSprintProgress(sprint),
  };
};

export const updateSprint = async (sprintId, actorId, input) =>
  withTransaction(async (session) => {
    const sprint = await findSprint(sprintId, session);
    await lockProjectForMutation(session, sprint.projectId);
    const context = await authorizeSprint(
      sprint,
      actorId,
      PROJECT_CAPABILITIES.MANAGE_SPRINTS,
      session,
    );
    assertWritable(context);
    requirePlanned(sprint);
    sprint.set(input);
    await sprint.save({ session });
    return { sprint: serializeSprint(sprint) };
  });

const transitionSprint = async (sprintId, actorId, action) => {
  const operationId = randomUUID();
  return withTransaction(async (session) => {
    const sprint = await findSprint(sprintId, session);
    await lockProjectForMutation(session, sprint.projectId);
    const context = await authorizeSprint(
      sprint,
      actorId,
      PROJECT_CAPABILITIES.CONTROL_SPRINT_LIFECYCLE,
      session,
    );
    assertWritable(context);
    if (action === "start") {
      if (sprint.status !== "PLANNED") {
        throw new AppError(409, "Only planned sprints can be started");
      }
      const activeSprint = await Sprint.findOne({
        projectId: sprint.projectId,
        status: "ACTIVE",
      })
        .select("_id")
        .session(session);
      if (activeSprint) {
        throw new AppError(409, "This project already has an active sprint");
      }
      sprint.status = "ACTIVE";
      sprint.startedAt = new Date();
      await sprint.save({ session });
      await appendActivity({
        session,
        eventKey: `${operationId}:sprint-started`,
        workspaceId: context.project.workspaceId,
        projectId: context.project._id,
        actorId,
        action: "SPRINT_STARTED",
        entityType: "SPRINT",
        entityId: sprint._id,
        description: "Started a sprint.",
        metadata: { previousStatus: "PLANNED", newStatus: "ACTIVE" },
      });
      return { sprint: serializeSprint(sprint) };
    }
    if (action === "complete") {
      if (sprint.status !== "ACTIVE") {
        throw new AppError(409, "Only active sprints can be completed");
      }
      const progress = await getSprintProgress(sprint, session);
      sprint.status = "COMPLETED";
      sprint.completedAt = new Date();
      await sprint.save({ session });
      await appendActivity({
        session,
        eventKey: `${operationId}:sprint-completed`,
        workspaceId: context.project.workspaceId,
        projectId: context.project._id,
        actorId,
        action: "SPRINT_COMPLETED",
        entityType: "SPRINT",
        entityId: sprint._id,
        description: "Completed a sprint.",
        metadata: { previousStatus: "ACTIVE", newStatus: "COMPLETED" },
      });
      return { sprint: serializeSprint(sprint), progress };
    }
    if (action === "cancel") {
      if (sprint.status !== "PLANNED") {
        throw new AppError(409, "Only planned sprints can be cancelled");
      }
      const tasks = await Task.find({
        projectId: sprint.projectId,
        sprintId: sprint._id,
      })
        .select("_id taskKey status storyPoints backlogOrder")
        .session(session);
      const returnedTaskKeys = await returnTasksToBacklog(
        tasks,
        sprint.projectId,
        sprint._id,
        session,
      );
      for (const task of tasks) {
        await appendActivity({
          session,
          eventKey: `${operationId}:${task._id}:task-removed-from-sprint`,
          workspaceId: context.project.workspaceId,
          projectId: context.project._id,
          actorId,
          action: "TASK_REMOVED_FROM_SPRINT",
          entityType: "TASK",
          entityId: task._id,
          description: `Returned task ${task.taskKey} to the product backlog.`,
          metadata: {
            entityKey: task.taskKey,
            relatedEntityId: sprint._id,
          },
        });
      }
      sprint.status = "CANCELLED";
      await sprint.save({ session });
      await appendActivity({
        session,
        eventKey: `${operationId}:sprint-cancelled`,
        workspaceId: context.project.workspaceId,
        projectId: context.project._id,
        actorId,
        action: "SPRINT_CANCELLED",
        entityType: "SPRINT",
        entityId: sprint._id,
        description: "Cancelled a sprint.",
        metadata: { previousStatus: "PLANNED", newStatus: "CANCELLED" },
      });
      return {
        sprint: serializeSprint(sprint),
        returnedToBacklog: {
          count: returnedTaskKeys.length,
          taskKeys: returnedTaskKeys,
        },
      };
    }
    throw new AppError(400, "Sprint lifecycle action is invalid");
  });
};

const mapActiveSprintConflict = (error) => {
  if (error?.code === 11000) {
    throw new AppError(409, "This project already has an active sprint");
  }
  throw error;
};

export const startSprint = async (sprintId, actorId) => {
  try {
    return await transitionSprint(sprintId, actorId, "start");
  } catch (error) {
    mapActiveSprintConflict(error);
  }
};

export const completeSprint = (sprintId, actorId) =>
  transitionSprint(sprintId, actorId, "complete");

export const cancelSprint = (sprintId, actorId) =>
  transitionSprint(sprintId, actorId, "cancel");

export const listSprintTasks = async (
  sprintId,
  userId,
  { page, limit },
) => {
  const sprint = await findSprint(sprintId);
  await authorizeSprint(sprint, userId);
  const query = { projectId: sprint.projectId, sprintId: sprint._id };
  const [tasks, total, progress] = await Promise.all([
    Task.find(query)
      .sort({ backlogOrder: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate({ path: "assigneeId", select: "name email avatar" })
      .populate({ path: "reporterId", select: "name email avatar" })
      .lean(),
    Task.countDocuments(query),
    getSprintProgress(sprint),
  ]);
  return {
    tasks: tasks.map(serializeTask),
    progress,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const addTasksToSprint = async (sprintId, actorId, taskIds) => {
  const operationId = randomUUID();
  return withTransaction(async (session) => {
    const sprint = await findSprint(sprintId, session);
    await lockProjectForMutation(session, sprint.projectId);
    const context = await authorizeSprint(
      sprint,
      actorId,
      PROJECT_CAPABILITIES.MANAGE_SPRINTS,
      session,
    );
    assertWritable(context);
    requirePlanned(sprint);
    const tasks = await getTaskSelection(
      taskIds,
      sprint.projectId,
      null,
      session,
    );
    requireAllTasks(tasks, taskIds);
    const result = await Task.updateMany(
      {
        _id: { $in: taskIds },
        projectId: sprint.projectId,
        sprintId: null,
      },
      { $set: { sprintId: sprint._id } },
      { session },
    );
    if (result.modifiedCount !== taskIds.length) {
      throw new AppError(409, "One or more backlog tasks have already moved");
    }
    for (const task of tasks) {
      await appendActivity({
        session,
        eventKey: `${operationId}:${task._id}:task-moved-to-sprint`,
        workspaceId: context.project.workspaceId,
        projectId: context.project._id,
        actorId,
        action: "TASK_MOVED_TO_SPRINT",
        entityType: "TASK",
        entityId: task._id,
        description: `Moved task ${task.taskKey} to a sprint.`,
        metadata: {
          entityKey: task.taskKey,
          relatedEntityId: sprint._id,
        },
      });
    }
    return {
      sprintId: sprint._id.toString(),
      taskIds: tasks.map((task) => task._id.toString()),
      count: tasks.length,
    };
  });
};

export const removeTasksFromSprint = async (
  sprintId,
  actorId,
  taskIds,
) => {
  const operationId = randomUUID();
  return withTransaction(async (session) => {
    const sprint = await findSprint(sprintId, session);
    await lockProjectForMutation(session, sprint.projectId);
    const context = await authorizeSprint(
      sprint,
      actorId,
      PROJECT_CAPABILITIES.MANAGE_SPRINTS,
      session,
    );
    assertWritable(context);
    requirePlanned(sprint);
    const tasks = await getTaskSelection(
      taskIds,
      sprint.projectId,
      sprint._id,
      session,
    );
    requireAllTasks(tasks, taskIds);
    const taskKeys = await returnTasksToBacklog(
      tasks,
      sprint.projectId,
      sprint._id,
      session,
    );
    for (const task of tasks) {
      await appendActivity({
        session,
        eventKey: `${operationId}:${task._id}:task-removed-from-sprint`,
        workspaceId: context.project.workspaceId,
        projectId: context.project._id,
        actorId,
        action: "TASK_REMOVED_FROM_SPRINT",
        entityType: "TASK",
        entityId: task._id,
        description: `Returned task ${task.taskKey} to the product backlog.`,
        metadata: {
          entityKey: task.taskKey,
          relatedEntityId: sprint._id,
        },
      });
    }
    return {
      sprintId: sprint._id.toString(),
      taskIds: tasks.map((task) => task._id.toString()),
      taskKeys,
      count: tasks.length,
    };
  });
};

export const moveTasksBetweenSprints = async (
  sprintId,
  actorId,
  sourceSprintId,
  taskIds,
) => {
  const operationId = randomUUID();
  return withTransaction(async (session) => {
    const targetSprint = await findSprint(sprintId, session);
    await lockProjectForMutation(session, targetSprint.projectId);
    const context = await authorizeSprint(
      targetSprint,
      actorId,
      PROJECT_CAPABILITIES.MANAGE_SPRINTS,
      session,
    );
    assertWritable(context);
    requirePlanned(targetSprint);
    if (targetSprint._id.toString() === sourceSprintId) {
      throw new AppError(400, "Source and target sprints must be different");
    }
    const sourceSprint = await Sprint.findOne({
      _id: sourceSprintId,
      projectId: targetSprint.projectId,
    }).session(session);
    if (!sourceSprint) {
      throw new AppError(404, "Source sprint not found");
    }
    requirePlanned(sourceSprint);
    const tasks = await getTaskSelection(
      taskIds,
      targetSprint.projectId,
      sourceSprint._id,
      session,
    );
    requireAllTasks(tasks, taskIds);
    const result = await Task.updateMany(
      {
        _id: { $in: taskIds },
        projectId: targetSprint.projectId,
        sprintId: sourceSprint._id,
      },
      { $set: { sprintId: targetSprint._id } },
      { session },
    );
    if (result.modifiedCount !== taskIds.length) {
      throw new AppError(409, "One or more sprint tasks have already moved");
    }
    for (const task of tasks) {
      await appendActivity({
        session,
        eventKey: `${operationId}:${task._id}:task-moved-between-sprints`,
        workspaceId: context.project.workspaceId,
        projectId: context.project._id,
        actorId,
        action: "TASK_MOVED_BETWEEN_SPRINTS",
        entityType: "TASK",
        entityId: task._id,
        description: `Moved task ${task.taskKey} between sprints.`,
        metadata: {
          entityKey: task.taskKey,
          relatedEntityId: targetSprint._id,
        },
      });
    }
    return {
      sourceSprintId: sourceSprint._id.toString(),
      targetSprintId: targetSprint._id.toString(),
      taskIds: tasks.map((task) => task._id.toString()),
      count: tasks.length,
    };
  });
};
