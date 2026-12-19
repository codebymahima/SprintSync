import { apiRequest } from "../auth/api.js";

export const getProjectMeetings = (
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
  return apiRequest(`/projects/${projectId}/meetings?${query}`, {
    accessToken,
  });
};

export const getMeeting = (accessToken, meetingId) =>
  apiRequest(`/meetings/${meetingId}`, { accessToken });

export const createMeeting = (accessToken, projectId, body) =>
  apiRequest(`/projects/${projectId}/meetings`, {
    method: "POST",
    body,
    accessToken,
  });

export const updateMeeting = (accessToken, meetingId, body) =>
  apiRequest(`/meetings/${meetingId}`, {
    method: "PATCH",
    body,
    accessToken,
  });

export const completeMeeting = (accessToken, meetingId) =>
  apiRequest(`/meetings/${meetingId}/complete`, {
    method: "POST",
    accessToken,
  });

export const cancelMeeting = (accessToken, meetingId) =>
  apiRequest(`/meetings/${meetingId}/cancel`, {
    method: "POST",
    accessToken,
  });

export const getMeetingUpdates = (
  accessToken,
  meetingId,
  { page = 1, limit = 100 } = {},
) =>
  apiRequest(`/meetings/${meetingId}/updates?page=${page}&limit=${limit}`, {
    accessToken,
  });

export const getMyMeetingUpdate = (accessToken, meetingId) =>
  apiRequest(`/meetings/${meetingId}/my-update`, { accessToken });

export const submitMeetingUpdate = (accessToken, meetingId, body) =>
  apiRequest(`/meetings/${meetingId}/updates`, {
    method: "POST",
    body,
    accessToken,
  });

export const updateMyMeetingUpdate = (accessToken, meetingId, body) =>
  apiRequest(`/meetings/${meetingId}/my-update`, {
    method: "PATCH",
    body,
    accessToken,
  });
