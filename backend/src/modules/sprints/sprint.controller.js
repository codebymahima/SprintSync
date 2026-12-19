import {
  addTasksToSprint,
  cancelSprint,
  completeSprint,
  createSprint,
  getSprint,
  listProjectSprints,
  listSprintTasks,
  moveTasksBetweenSprints,
  removeTasksFromSprint,
  startSprint,
  updateSprint,
} from "./sprint.service.js";

export const postSprint = async (req, res) => {
  const data = await createSprint(
    req.params.projectId,
    req.auth.userId,
    req.validatedSprintBody,
  );
  res.status(201).json({ success: true, data });
};

export const getProjectSprints = async (req, res) => {
  const data = await listProjectSprints(
    req.params.projectId,
    req.auth.userId,
    req.sprintListQuery,
  );
  res.status(200).json({ success: true, data });
};

export const getSprintDetails = async (req, res) => {
  const data = await getSprint(req.params.sprintId, req.auth.userId);
  res.status(200).json({ success: true, data });
};

export const patchSprint = async (req, res) => {
  const data = await updateSprint(
    req.params.sprintId,
    req.auth.userId,
    req.validatedSprintBody,
  );
  res.status(200).json({ success: true, data });
};

export const postStartSprint = async (req, res) => {
  const data = await startSprint(req.params.sprintId, req.auth.userId);
  res.status(200).json({ success: true, data });
};

export const postCompleteSprint = async (req, res) => {
  const data = await completeSprint(req.params.sprintId, req.auth.userId);
  res.status(200).json({ success: true, data });
};

export const postCancelSprint = async (req, res) => {
  const data = await cancelSprint(req.params.sprintId, req.auth.userId);
  res.status(200).json({ success: true, data });
};

export const getSprintTasks = async (req, res) => {
  const data = await listSprintTasks(
    req.params.sprintId,
    req.auth.userId,
    req.sprintTaskPagination,
  );
  res.status(200).json({ success: true, data });
};

export const postSprintTasks = async (req, res) => {
  const data = await addTasksToSprint(
    req.params.sprintId,
    req.auth.userId,
    req.validatedTaskIds.taskIds,
  );
  res.status(200).json({ success: true, data });
};

export const deleteSprintTasks = async (req, res) => {
  const data = await removeTasksFromSprint(
    req.params.sprintId,
    req.auth.userId,
    req.validatedTaskIds.taskIds,
  );
  res.status(200).json({ success: true, data });
};

export const postMoveSprintTasks = async (req, res) => {
  const data = await moveTasksBetweenSprints(
    req.params.sprintId,
    req.auth.userId,
    req.validatedSprintMove.sourceSprintId,
    req.validatedSprintMove.taskIds,
  );
  res.status(200).json({ success: true, data });
};
