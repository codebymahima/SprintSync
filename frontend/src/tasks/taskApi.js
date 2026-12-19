import { apiRequest } from "../auth/api.js";

export const getProjectTasks = (
  accessToken,
  projectId,
  { page = 1, limit = 25, ...filters } = {},
) => {
  const query = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== "" && value !== null && value !== undefined) {
      query.set(key, String(value));
    }
  });
  return apiRequest(`/projects/${projectId}/tasks?${query}`, { accessToken });
};

export const createTask = (accessToken, projectId, body) =>
  apiRequest(`/projects/${projectId}/tasks`, {
    method: "POST",
    body,
    accessToken,
  });

export const getTask = (accessToken, taskId) =>
  apiRequest(`/tasks/${taskId}`, { accessToken });

export const updateTask = (accessToken, taskId, body) =>
  apiRequest(`/tasks/${taskId}`, {
    method: "PATCH",
    body,
    accessToken,
  });

export const updateTaskStatus = (accessToken, taskId, status) =>
  apiRequest(`/tasks/${taskId}/status`, {
    method: "PATCH",
    body: { status },
    accessToken,
  });

export const updateTaskAssignee = (accessToken, taskId, assigneeId) =>
  apiRequest(`/tasks/${taskId}/assignee`, {
    method: "PATCH",
    body: { assigneeId },
    accessToken,
  });

export const reorderProjectBacklog = (
  accessToken,
  projectId,
  taskIds,
  beforeTaskId = null,
) =>
  apiRequest(`/projects/${projectId}/backlog/reorder`, {
    method: "PATCH",
    body: { taskIds, beforeTaskId },
    accessToken,
  });
