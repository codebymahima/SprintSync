import {
  createTask,
  getTask,
  listProjectBacklog,
  reorderProjectBacklog,
  updateTaskAssignee,
  updateTaskDetails,
  updateTaskStatus,
} from "./task.service.js";

export const postTask = async (req, res) => {
  const data = await createTask(
    req.params.projectId,
    req.auth.userId,
    req.validatedTaskBody,
  );
  res.status(201).json({ success: true, data });
};

export const getProjectTasks = async (req, res) => {
  const data = await listProjectBacklog(
    req.params.projectId,
    req.auth.userId,
    req.taskListQuery,
  );
  res.status(200).json({ success: true, data });
};

export const getTaskDetails = async (req, res) => {
  const data = await getTask(req.params.taskId, req.auth.userId);
  res.status(200).json({ success: true, data });
};

export const patchTaskDetails = async (req, res) => {
  const data = await updateTaskDetails(
    req.params.taskId,
    req.auth.userId,
    req.validatedTaskBody,
  );
  res.status(200).json({ success: true, data });
};

export const patchTaskStatus = async (req, res) => {
  const data = await updateTaskStatus(
    req.params.taskId,
    req.auth.userId,
    req.validatedTaskBody.status,
  );
  res.status(200).json({ success: true, data });
};

export const patchTaskAssignee = async (req, res) => {
  const data = await updateTaskAssignee(
    req.params.taskId,
    req.auth.userId,
    req.validatedTaskBody.assigneeId,
  );
  res.status(200).json({ success: true, data });
};

export const patchBacklogOrder = async (req, res) => {
  const data = await reorderProjectBacklog(
    req.params.projectId,
    req.auth.userId,
    req.validatedBacklogReorder,
  );
  res.status(200).json({ success: true, data });
};
