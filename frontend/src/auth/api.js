const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();
if (import.meta.env.PROD && !configuredApiUrl) {
  throw new Error("VITE_API_URL must be configured for production builds");
}

const API_BASE_URL = (
  configuredApiUrl || "http://localhost:5000/api/v1"
).replace(/\/+$/, "");

export const apiRequest = async (
  path,
  { method = "GET", body, accessToken } = {},
) => {
  const headers = { Accept: "application/json" };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    credentials: "include",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (response.status === 204) {
    return null;
  }

  const payload = await response.json();
  if (!response.ok) {
    const error = new Error(payload.message || "The request could not be completed");
    error.status = response.status;
    throw error;
  }

  if (!payload.success || !payload.data) {
    throw new Error("The server returned an unexpected response");
  }

  return payload.data;
};
