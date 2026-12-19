import { apiRequest } from "../auth/api.js";

export const getWorkspaceProjects = (
  accessToken,
  workspaceId,
  page = 1,
  limit = 25,
) =>
  apiRequest(
    `/workspaces/${workspaceId}/projects?page=${page}&limit=${limit}`,
    { accessToken },
  );

export const createWorkspaceProject = (accessToken, workspaceId, body) =>
  apiRequest(`/workspaces/${workspaceId}/projects`, {
    method: "POST",
    body,
    accessToken,
  });

export const getProject = (accessToken, projectId) =>
  apiRequest(`/projects/${projectId}`, { accessToken });

export const updateProject = (accessToken, projectId, body) =>
  apiRequest(`/projects/${projectId}`, {
    method: "PATCH",
    body,
    accessToken,
  });

export const getProjectMembers = (
  accessToken,
  projectId,
  page = 1,
  limit = 25,
) =>
  apiRequest(`/projects/${projectId}/members?page=${page}&limit=${limit}`, {
    accessToken,
  });

export const addProjectMember = (accessToken, projectId, body) =>
  apiRequest(`/projects/${projectId}/members`, {
    method: "POST",
    body,
    accessToken,
  });

export const updateProjectMember = (
  accessToken,
  projectId,
  membershipId,
  body,
) =>
  apiRequest(`/projects/${projectId}/members/${membershipId}`, {
    method: "PATCH",
    body,
    accessToken,
  });

export const removeProjectMember = (accessToken, projectId, membershipId) =>
  apiRequest(`/projects/${projectId}/members/${membershipId}`, {
    method: "DELETE",
    accessToken,
  });

export const createProjectInvitation = (accessToken, projectId, body) =>
  apiRequest(`/projects/${projectId}/invitations`, {
    method: "POST",
    body,
    accessToken,
  });

export const getProjectInvitations = (
  accessToken,
  projectId,
  page = 1,
  status = "",
) => {
  const query = new URLSearchParams({ page: String(page), limit: "25" });
  if (status) {
    query.set("status", status);
  }
  return apiRequest(`/projects/${projectId}/invitations?${query}`, {
    accessToken,
  });
};

export const revokeProjectInvitation = (
  accessToken,
  projectId,
  invitationId,
) =>
  apiRequest(
    `/projects/${projectId}/invitations/${invitationId}/revoke`,
    { method: "POST", accessToken },
  );

export const previewProjectInvitation = (accessToken, token) =>
  apiRequest(`/project-invitations/${encodeURIComponent(token)}/preview`, {
    method: "POST",
    accessToken,
  });

export const acceptProjectInvitation = (accessToken, token) =>
  apiRequest(`/project-invitations/${encodeURIComponent(token)}/accept`, {
    method: "POST",
    accessToken,
  });
