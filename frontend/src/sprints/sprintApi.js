import { apiRequest } from "../auth/api.js";

export const getProjectSprints = (
  accessToken,
  projectId,
  { page = 1, limit = 100, status } = {},
) => {
  const query = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (status) {
    query.set("status", status);
  }
  return apiRequest(`/projects/${projectId}/sprints?${query}`, { accessToken });
};

export const getSprint = (accessToken, sprintId) =>
  apiRequest(`/sprints/${sprintId}`, { accessToken });

export const createSprint = (accessToken, projectId, body) =>
  apiRequest(`/projects/${projectId}/sprints`, {
    method: "POST",
    body,
    accessToken,
  });

export const updateSprint = (accessToken, sprintId, body) =>
  apiRequest(`/sprints/${sprintId}`, {
    method: "PATCH",
    body,
    accessToken,
  });

export const startSprint = (accessToken, sprintId) =>
  apiRequest(`/sprints/${sprintId}/start`, {
    method: "POST",
    accessToken,
  });

export const completeSprint = (accessToken, sprintId) =>
  apiRequest(`/sprints/${sprintId}/complete`, {
    method: "POST",
    accessToken,
  });

export const cancelSprint = (accessToken, sprintId) =>
  apiRequest(`/sprints/${sprintId}/cancel`, {
    method: "POST",
    accessToken,
  });

export const getSprintTasks = (
  accessToken,
  sprintId,
  { page = 1, limit = 100 } = {},
) =>
  apiRequest(`/sprints/${sprintId}/tasks?page=${page}&limit=${limit}`, {
    accessToken,
  });

export const addSprintTasks = (accessToken, sprintId, taskIds) =>
  apiRequest(`/sprints/${sprintId}/tasks`, {
    method: "POST",
    body: { taskIds },
    accessToken,
  });

export const removeSprintTasks = (accessToken, sprintId, taskIds) =>
  apiRequest(`/sprints/${sprintId}/tasks`, {
    method: "DELETE",
    body: { taskIds },
    accessToken,
  });

export const moveSprintTasks = (
  accessToken,
  targetSprintId,
  sourceSprintId,
  taskIds,
) =>
  apiRequest(`/sprints/${targetSprintId}/tasks/move`, {
    method: "POST",
    body: { sourceSprintId, taskIds },
    accessToken,
  });
