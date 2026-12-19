import { apiRequest } from "../auth/api.js";

export const getProjectActivities = (
  accessToken,
  projectId,
  { page = 1, limit = 20 } = {},
) => {
  const query = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  return apiRequest(`/projects/${projectId}/activities?${query}`, {
    accessToken,
  });
};
