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
import Task from "./task.model.js";
import { createInAppNotification } from "../notifications/notification.service.js";

const BACKLOG_ORDER_GAP = 1024;
const sameValue = (left, right) => {
  if (left === right) {
    return true;
  }
  if (left == null || right == null) {
    return false;
  }
  if (left instanceof Date || right instanceof Date) {
    return new Date(left).getTime() === new Date(right).getTime();
  }
  if (left?._bsontype === "ObjectId" || right?._bsontype === "ObjectId") {
    return left.toString() === right.toString();
  }
  return Object.is(left, right);
};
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
      throw new AppError(503, "Task changes require MongoDB transaction support");
    }
    throw error;
  } finally {
    await session.endSession();
  }
};

const mapDuplicateTaskKey = (error) => {
  if (error?.code === 11000) {
    throw new AppError(409, "A task with this key already exists in the project");
  }
  throw error;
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
    task.assigneeId && typeof task.assigneeId === "object"
      ? task.assigneeId._id.toString()
      : task.assigneeId?.toString() ?? null,
  assignee: serializePerson(task.assigneeId),
  reporterId:
    task.reporterId && typeof task.reporterId === "object"
      ? task.reporterId._id.toString()
      : task.reporterId.toString(),
  reporter: serializePerson(task.reporterId),
  dueDate: task.dueDate,
  acceptanceCriteria: task.acceptanceCriteria,
  backlogOrder: task.backlogOrder,
  createdAt: task.createdAt,
  updatedAt: task.updatedAt,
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
    throw new AppError(403, "You do not have access to this project's tasks");
  }
  return { project, workspace, projectMembership };
};

const assertCapability = (context, capability) => {
  if (
    !rolesHaveProjectCapability(context.projectMembership.roles, capability)
  ) {
    throw new AppError(403, "You do not have permission for this task action");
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

const validateAssignee = async (context, assigneeId, session) => {
  if (!assigneeId) {
    return null;
  }
  const projectMembership = await ProjectMembership.findOne({
    workspaceId: context.project.workspaceId,
    projectId: context.project._id,
    userId: assigneeId,
    membershipStatus: "ACTIVE",
  })
    .select("_id")
    .session(session);
  const workspaceMembership = await WorkspaceMembership.findOne({
    workspaceId: context.project.workspaceId,
    userId: assigneeId,
    membershipStatus: "ACTIVE",
  })
    .select("_id")
    .session(session);
  if (!projectMembership || !workspaceMembership) {
    throw new AppError(
      409,
      "Assignee must be an active member of this project and workspace",
    );
  }
  return assigneeId;
};

const populateTask = (query) =>
  query
    .populate({ path: "assigneeId", select: "name email avatar" })
    .populate({ path: "reporterId", select: "name email avatar" });

const findAuthorizedTask = async (taskId, userId, session) => {
  const task = await applySession(Task.findById(taskId), session);
  if (!task) {
    throw new AppError(404, "Task not found");
  }
  const context = await loadProjectContext(task.projectId, userId, session);
  return { task, context };
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const createTask = async (projectId, reporterId, input) => {
  const operationId = randomUUID();
  try {
    return await withTransaction(async (session) => {
      await lockProjectForMutation(session, projectId);
      const context = await loadProjectContext(projectId, reporterId, session);
      assertCapability(context, PROJECT_CAPABILITIES.MANAGE_BACKLOG);
      assertWritable(context);
      if (input.assigneeId) {
        assertCapability(context, PROJECT_CAPABILITIES.ASSIGN_TASKS);
      }

      const assigneeId = await validateAssignee(
        context,
        input.assigneeId,
        session,
      );
      await Project.updateOne(
        {
          _id: context.project._id,
          workspaceId: context.project.workspaceId,
          nextTaskNumber: { $exists: false },
        },
        { $set: { nextTaskNumber: 1 } },
        { session },
      );
      const projectWithAllocatedNumber = await Project.findOneAndUpdate(
        {
          _id: context.project._id,
          workspaceId: context.project.workspaceId,
          status: "ACTIVE",
          nextTaskNumber: { $gte: 1 },
        },
        { $inc: { nextTaskNumber: 1 } },
        { new: false, session },
      );
      if (!projectWithAllocatedNumber) {
        throw new AppError(409, "Project task counter is unavailable");
      }
      const taskNumber = projectWithAllocatedNumber.nextTaskNumber;
      if (!Number.isSafeInteger(taskNumber) || taskNumber < 1) {
        throw new AppError(409, "Project task counter is invalid");
      }
      const lastBacklogTask = await Task.findOne({
        projectId: context.project._id,
        sprintId: null,
      })
        .sort({ backlogOrder: -1, _id: -1 })
        .select("backlogOrder")
        .session(session);
      const [task] = await Task.create(
        [
          {
            ...input,
            projectId: context.project._id,
            sprintId: null,
            taskKey: `${projectWithAllocatedNumber.key}-${taskNumber}`,
            reporterId,
            assigneeId,
            backlogOrder:
              (lastBacklogTask?.backlogOrder ?? 0) + BACKLOG_ORDER_GAP,
          },
        ],
        { session },
      );
      const populated = await populateTask(
        Task.findOne({
          _id: task._id,
          projectId: context.project._id,
        }).session(session),
      ).lean();
      await appendActivity({
        session,
        eventKey: `${operationId}:task-created`,
        workspaceId: context.project.workspaceId,
        projectId: context.project._id,
        actorId: reporterId,
        action: "TASK_CREATED",
        entityType: "TASK",
        entityId: task._id,
        description: `Created task ${task.taskKey}.`,
        metadata: { entityKey: task.taskKey },
      });
      if (assigneeId) {
        await appendActivity({
          session,
          eventKey: `${operationId}:task-assigned`,
          workspaceId: context.project.workspaceId,
          projectId: context.project._id,
          actorId: reporterId,
          action: "TASK_ASSIGNED",
          entityType: "TASK",
          entityId: task._id,
          description: `Assigned task ${task.taskKey}.`,
          metadata: { entityKey: task.taskKey },
        });
        await createInAppNotification({
          session,
          operationId,
          actorId: reporterId,
          recipientId: assigneeId,
          workspaceId: context.project.workspaceId,
          projectId: context.project._id,
          type: "TASK_ASSIGNED",
          title: "Task assigned",
          message: `You were assigned task ${task.taskKey}.`,
          relatedEntityType: "TASK",
          relatedEntityId: task._id,
        });
      }
      return { task: serializeTask(populated) };
    });
  } catch (error) {
    mapDuplicateTaskKey(error);
  }
};

export const listProjectBacklog = async (
  projectId,
  userId,
  { page, limit, filters },
) => {
  const context = await loadProjectContext(projectId, userId);
  assertCapability(context, PROJECT_CAPABILITIES.VIEW);
  const query = { projectId: context.project._id, sprintId: null };
  for (const field of ["status", "priority", "type", "assigneeId"]) {
    if (Object.hasOwn(filters, field)) {
      query[field] = filters[field];
    }
  }
  if (filters.q) {
    const search = new RegExp(escapeRegex(filters.q), "i");
    query.$or = [{ title: search }, { taskKey: search }];
  }
  const [tasks, total] = await Promise.all([
    populateTask(
      Task.find(query)
        .sort({ backlogOrder: 1, _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit),
    ).lean(),
    Task.countDocuments(query),
  ]);
  return {
    tasks: tasks.map(serializeTask),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getTask = async (taskId, userId) => {
  const { task, context } = await findAuthorizedTask(taskId, userId);
  assertCapability(context, PROJECT_CAPABILITIES.VIEW);
  const populated = await populateTask(
    Task.findOne({ _id: task._id, projectId: context.project._id }),
  ).lean();
  return { task: serializeTask(populated) };
};

export const updateTaskDetails = async (taskId, actorId, input) => {
  const operationId = randomUUID();
  return withTransaction(async (session) => {
    const task = await Task.findById(taskId).session(session);
    if (!task) {
      throw new AppError(404, "Task not found");
    }
    await lockProjectForMutation(session, task.projectId);
    const context = await loadProjectContext(task.projectId, actorId, session);
    assertCapability(context, PROJECT_CAPABILITIES.MANAGE_BACKLOG);
    assertWritable(context);
    const update = { ...input };
    if (Object.hasOwn(update, "assigneeId")) {
      assertCapability(context, PROJECT_CAPABILITIES.ASSIGN_TASKS);
      update.assigneeId = await validateAssignee(
        context,
        update.assigneeId,
        session,
      );
    }
    const changedFields = Object.keys(update).filter(
      (field) => !sameValue(task[field], update[field]),
    );
    if (changedFields.length === 0) {
      const currentTask = await populateTask(
        Task.findOne({ _id: task._id, projectId: context.project._id }).session(
          session,
        ),
      ).lean();
      return { task: serializeTask(currentTask) };
    }
    const updated = await Task.findOneAndUpdate(
      { _id: taskId, projectId: context.project._id },
      { $set: update },
      { new: true, runValidators: true, session },
    );
    if (!updated) {
      throw new AppError(404, "Task not found");
    }
    const populated = await populateTask(
      Task.findOne({
        _id: updated._id,
        projectId: context.project._id,
      }).session(session),
    ).lean();
    const assigneeChanged = changedFields.includes("assigneeId");
    const detailFields = changedFields.filter((field) => field !== "assigneeId");
    if (detailFields.length > 0) {
      await appendActivity({
        session,
        eventKey: `${operationId}:task-updated`,
        workspaceId: context.project.workspaceId,
        projectId: context.project._id,
        actorId,
        action: "TASK_UPDATED",
        entityType: "TASK",
        entityId: updated._id,
        description: `Updated task ${updated.taskKey}.`,
        metadata: {
          entityKey: updated.taskKey,
          changedFields: detailFields,
        },
      });
    }
    if (assigneeChanged) {
      const wasPreviouslyAssigned = Boolean(task.assigneeId);
      const action = wasPreviouslyAssigned ? "TASK_REASSIGNED" : "TASK_ASSIGNED";
      await appendActivity({
        session,
        eventKey: `${operationId}:task-assignment-changed`,
        workspaceId: context.project.workspaceId,
        projectId: context.project._id,
        actorId,
        action,
        entityType: "TASK",
        entityId: updated._id,
        description: `${
          wasPreviouslyAssigned ? "Reassigned" : "Assigned"
        } task ${updated.taskKey}.`,
        metadata: { entityKey: updated.taskKey },
      });
      if (updated.assigneeId) {
        await createInAppNotification({
          session,
          operationId,
          actorId,
          recipientId: updated.assigneeId,
          workspaceId: context.project.workspaceId,
          projectId: context.project._id,
          type: action,
          title: wasPreviouslyAssigned ? "Task reassigned" : "Task assigned",
          message: `You were assigned task ${updated.taskKey}.`,
          relatedEntityType: "TASK",
          relatedEntityId: updated._id,
        });
      }
    }
    return { task: serializeTask(populated) };
  });
};

export const updateTaskStatus = async (taskId, actorId, status) => {
  const operationId = randomUUID();
  return withTransaction(async (session) => {
    const task = await Task.findById(taskId).session(session);
    if (!task) {
      throw new AppError(404, "Task not found");
    }
    await lockProjectForMutation(session, task.projectId);
    const context = await loadProjectContext(task.projectId, actorId, session);
    assertCapability(context, PROJECT_CAPABILITIES.UPDATE_TASK_STATUS);
    assertWritable(context);
    if (task.status === status) {
      const currentTask = await populateTask(
        Task.findOne({ _id: task._id, projectId: context.project._id }).session(
          session,
        ),
      ).lean();
      return { task: serializeTask(currentTask) };
    }
    const updated = await Task.findOneAndUpdate(
      { _id: taskId, projectId: context.project._id },
      { $set: { status } },
      { new: true, runValidators: true, session },
    );
    if (!updated) {
      throw new AppError(404, "Task not found");
    }
    const populated = await populateTask(
      Task.findOne({
        _id: updated._id,
        projectId: context.project._id,
      }).session(session),
    ).lean();
    await appendActivity({
      session,
      eventKey: `${operationId}:task-status-changed`,
      workspaceId: context.project.workspaceId,
      projectId: context.project._id,
      actorId,
      action: "TASK_STATUS_CHANGED",
      entityType: "TASK",
      entityId: updated._id,
      description: `Changed task ${updated.taskKey} status.`,
      metadata: {
        entityKey: updated.taskKey,
        previousStatus: task.status,
        newStatus: updated.status,
      },
    });
    return { task: serializeTask(populated) };
  });
};

export const updateTaskAssignee = async (taskId, actorId, assigneeId) => {
  const operationId = randomUUID();
  return withTransaction(async (session) => {
    const task = await Task.findById(taskId).session(session);
    if (!task) {
      throw new AppError(404, "Task not found");
    }
    await lockProjectForMutation(session, task.projectId);
    const context = await loadProjectContext(task.projectId, actorId, session);
    assertCapability(context, PROJECT_CAPABILITIES.ASSIGN_TASKS);
    assertWritable(context);
    const validatedAssigneeId = await validateAssignee(
      context,
      assigneeId,
      session,
    );
    if (sameValue(task.assigneeId, validatedAssigneeId)) {
      const currentTask = await populateTask(
        Task.findOne({ _id: task._id, projectId: context.project._id }).session(
          session,
        ),
      ).lean();
      return { task: serializeTask(currentTask) };
    }
    const updated = await Task.findOneAndUpdate(
      { _id: taskId, projectId: context.project._id },
      { $set: { assigneeId: validatedAssigneeId } },
      { new: true, runValidators: true, session },
    );
    if (!updated) {
      throw new AppError(404, "Task not found");
    }
    const populated = await populateTask(
      Task.findOne({
        _id: updated._id,
        projectId: context.project._id,
      }).session(session),
    ).lean();
    const wasPreviouslyAssigned = Boolean(task.assigneeId);
    const action = wasPreviouslyAssigned ? "TASK_REASSIGNED" : "TASK_ASSIGNED";
    await appendActivity({
      session,
      eventKey: `${operationId}:task-assignment-changed`,
      workspaceId: context.project.workspaceId,
      projectId: context.project._id,
      actorId,
      action,
      entityType: "TASK",
      entityId: updated._id,
      description: `${
        wasPreviouslyAssigned ? "Reassigned" : "Assigned"
      } task ${updated.taskKey}.`,
      metadata: { entityKey: updated.taskKey },
    });
    if (updated.assigneeId) {
      await createInAppNotification({
        session,
        operationId,
        actorId,
        recipientId: updated.assigneeId,
        workspaceId: context.project.workspaceId,
        projectId: context.project._id,
        type: action,
        title: wasPreviouslyAssigned ? "Task reassigned" : "Task assigned",
        message: `You were assigned task ${updated.taskKey}.`,
        relatedEntityType: "TASK",
        relatedEntityId: updated._id,
      });
    }
    return { task: serializeTask(populated) };
  });
};

export const reorderProjectBacklog = async (
  projectId,
  actorId,
  { taskIds, beforeTaskId },
) =>
  withTransaction(async (session) => {
    await lockProjectForMutation(session, projectId);
    const context = await loadProjectContext(projectId, actorId, session);
    assertCapability(context, PROJECT_CAPABILITIES.MANAGE_BACKLOG);
    assertWritable(context);
    const selectedTasks = await Task.find({
      _id: { $in: taskIds },
      projectId: context.project._id,
      sprintId: null,
    })
      .select("_id backlogOrder")
      .session(session);
    if (selectedTasks.length !== taskIds.length) {
      throw new AppError(400, "Every task to reorder must be in this project backlog");
    }

    const selectedIdSet = new Set(taskIds);
    const selectedInRequestOrder = taskIds.map((id) =>
      selectedTasks.find((task) => task._id.toString() === id),
    );

    if (beforeTaskId === null) {
      const lastTask = await Task.findOne({
        projectId: context.project._id,
        sprintId: null,
        _id: { $nin: taskIds },
      })
        .sort({ backlogOrder: -1, _id: -1 })
        .select("backlogOrder")
        .session(session);
      const lastOrder = lastTask?.backlogOrder ?? 0;
      await Task.bulkWrite(
        selectedInRequestOrder.map((task, index) => ({
          updateOne: {
            filter: {
              _id: task._id,
              projectId: context.project._id,
              sprintId: null,
            },
            update: {
              $set: { backlogOrder: lastOrder + (index + 1) * BACKLOG_ORDER_GAP },
            },
          },
        })),
        { session },
      );
    } else {
      const anchor = await Task.findOne({
        _id: beforeTaskId,
        projectId: context.project._id,
        sprintId: null,
      })
        .select("_id backlogOrder")
        .session(session);
      if (!anchor) {
        throw new AppError(400, "beforeTaskId must identify a backlog task in this project");
      }
      const left = await Task.findOne({
        projectId: context.project._id,
        sprintId: null,
        _id: { $nin: [...taskIds, beforeTaskId] },
        backlogOrder: { $lt: anchor.backlogOrder },
      })
        .sort({ backlogOrder: -1, _id: -1 })
        .select("backlogOrder")
        .session(session);
      const lowerBound = left?.backlogOrder ?? 0;
      const gap = anchor.backlogOrder - lowerBound;

      if (gap > selectedInRequestOrder.length) {
        const step = Math.floor(gap / (selectedInRequestOrder.length + 1));
        await Task.bulkWrite(
          selectedInRequestOrder.map((task, index) => ({
            updateOne: {
              filter: {
                _id: task._id,
                projectId: context.project._id,
                sprintId: null,
              },
              update: {
                $set: { backlogOrder: lowerBound + step * (index + 1) },
              },
            },
          })),
          { session },
        );
      } else {
        const orderedTasks = await Task.find({
          projectId: context.project._id,
          sprintId: null,
        })
          .sort({ backlogOrder: 1, _id: 1 })
          .select("_id")
          .session(session);
        const remaining = orderedTasks.filter(
          (task) => !selectedIdSet.has(task._id.toString()),
        );
        const anchorIndex = remaining.findIndex(
          (task) => task._id.toString() === beforeTaskId,
        );
        if (anchorIndex < 0) {
          throw new AppError(400, "beforeTaskId must identify a backlog task in this project");
        }
        const reordered = [
          ...remaining.slice(0, anchorIndex),
          ...selectedInRequestOrder,
          ...remaining.slice(anchorIndex),
        ];
        await Task.bulkWrite(
          reordered.map((task, index) => ({
            updateOne: {
              filter: {
                _id: task._id,
                projectId: context.project._id,
                sprintId: null,
              },
              update: {
                $set: { backlogOrder: (index + 1) * BACKLOG_ORDER_GAP },
              },
            },
          })),
          { session },
        );
      }
    }
    return { projectId: context.project._id.toString(), movedTaskIds: taskIds };
  });
