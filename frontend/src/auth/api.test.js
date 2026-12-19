import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "./api.js";

const jsonResponse = (status, payload) => ({
  status,
  ok: status >= 200 && status < 300,
  json: vi.fn().mockResolvedValue(payload),
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiRequest", () => {
  it("sends credentials, JSON, and the bearer token for authenticated mutations", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(201, { success: true, data: { id: "project-1" } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await apiRequest("/projects", {
      method: "POST",
      body: { name: "SprintSync" },
      accessToken: "access-token",
    });

    expect(result).toEqual({ id: "project-1" });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/v1\/projects$/),
      {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: "Bearer access-token",
        },
        body: JSON.stringify({ name: "SprintSync" }),
      },
    );
  });

  it("preserves API errors and handles 204 responses without parsing JSON", async () => {
    const forbiddenFetch = vi.fn().mockResolvedValue(
      jsonResponse(403, { success: false, message: "Not permitted" }),
    );
    vi.stubGlobal("fetch", forbiddenFetch);
    await expect(apiRequest("/private")).rejects.toMatchObject({
      message: "Not permitted",
      status: 403,
    });

    const emptyResponse = { status: 204, ok: true, json: vi.fn() };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(emptyResponse));
    await expect(apiRequest("/auth/logout", { method: "POST" })).resolves.toBeNull();
    expect(emptyResponse.json).not.toHaveBeenCalled();
  });

  it("rejects malformed success payloads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse(200, { success: true })),
    );
    await expect(apiRequest("/projects")).rejects.toThrow(
      "The server returned an unexpected response",
    );
  });
});
