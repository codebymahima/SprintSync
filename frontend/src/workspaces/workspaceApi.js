import { apiRequest } from "../auth/api.js";

export const getWorkspaces = (accessToken) =>
  apiRequest("/workspaces", { accessToken });

export const createWorkspace = (accessToken, body) =>
  apiRequest("/workspaces", { method: "POST", body, accessToken });

export const getWorkspace = (accessToken, workspaceId) =>
  apiRequest(`/workspaces/${workspaceId}`, { accessToken });

export const updateWorkspace = (accessToken, workspaceId, body) =>
  apiRequest(`/workspaces/${workspaceId}`, {
    method: "PATCH",
    body,
    accessToken,
  });

export const getWorkspaceMembers = (
  accessToken,
  workspaceId,
  page = 1,
  limit = 25,
) =>
  apiRequest(`/workspaces/${workspaceId}/members?page=${page}&limit=${limit}`, {
    accessToken,
  });

export const updateWorkspaceMember = (
  accessToken,
  workspaceId,
  membershipId,
  body,
) =>
  apiRequest(`/workspaces/${workspaceId}/members/${membershipId}`, {
    method: "PATCH",
    body,
    accessToken,
  });

export const validateWorkspaceJoinCode = (accessToken, joinCode) =>
  apiRequest("/workspace-join/validate-code", {
    method: "POST",
    body: { joinCode },
    accessToken,
  });

export const submitWorkspaceJoinRequest = (accessToken, body) =>
  apiRequest("/workspace-join/requests", {
    method: "POST",
    body,
    accessToken,
  });

export const getMyWorkspaceJoinRequests = (accessToken) =>
  apiRequest("/workspace-join/requests/mine", { accessToken });

export const createWorkspaceInvitation = (accessToken, workspaceId, invitedEmail) =>
  apiRequest(`/workspaces/${workspaceId}/invitations`, {
    method: "POST",
    body: { invitedEmail },
    accessToken,
  });

export const getWorkspaceInvitations = (accessToken, workspaceId, page = 1) =>
  apiRequest(`/workspaces/${workspaceId}/invitations?page=${page}&limit=25`, {
    accessToken,
  });

export const revokeWorkspaceInvitation = (
  accessToken,
  workspaceId,
  invitationId,
) =>
  apiRequest(
    `/workspaces/${workspaceId}/invitations/${invitationId}/revoke`,
    { method: "POST", accessToken },
  );

export const updateWorkspaceJoinCode = (accessToken, workspaceId, action) =>
  apiRequest(`/workspaces/${workspaceId}/join-code`, {
    method: "PATCH",
    body: { action },
    accessToken,
  });

export const getWorkspaceJoinRequests = (
  accessToken,
  workspaceId,
  page = 1,
) =>
  apiRequest(`/workspaces/${workspaceId}/join-requests?page=${page}&limit=25&status=PENDING`, {
    accessToken,
  });

export const reviewWorkspaceJoinRequest = (
  accessToken,
  workspaceId,
  requestId,
  body,
) =>
  apiRequest(`/workspaces/${workspaceId}/join-requests/${requestId}`, {
    method: "PATCH",
    body,
    accessToken,
  });

export const cancelWorkspaceJoinRequest = (
  accessToken,
  workspaceId,
  requestId,
) =>
  apiRequest(
    `/workspaces/${workspaceId}/join-requests/${requestId}/cancel`,
    { method: "POST", accessToken },
  );

export const previewWorkspaceInvitation = (accessToken, token) =>
  apiRequest(`/invitations/workspace/${encodeURIComponent(token)}/preview`, {
    method: "POST",
    accessToken,
  });

export const acceptWorkspaceInvitation = (
  accessToken,
  token,
  employeeId,
) =>
  apiRequest(`/invitations/workspace/${encodeURIComponent(token)}/accept`, {
    method: "POST",
    body: { employeeId },
    accessToken,
  });
