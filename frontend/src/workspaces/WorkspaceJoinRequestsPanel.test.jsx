import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WorkspaceJoinRequestsPanel from "./WorkspaceJoinRequestsPanel.jsx";
import {
  getWorkspaceJoinRequests,
  reviewWorkspaceJoinRequest,
} from "./workspaceApi.js";

vi.mock("./workspaceApi.js", () => ({
  cancelWorkspaceJoinRequest: vi.fn(),
  getWorkspaceJoinRequests: vi.fn(),
  reviewWorkspaceJoinRequest: vi.fn(),
}));

afterEach(cleanup);

beforeEach(() => {
  getWorkspaceJoinRequests.mockReset();
  reviewWorkspaceJoinRequest.mockReset();
  getWorkspaceJoinRequests
    .mockResolvedValueOnce({
      requests: [
        {
          id: "request-1",
          user: { name: "Sam Member", email: "sam@example.test" },
          createdAt: "2025-01-01T00:00:00.000Z",
          employeeId: null,
        },
      ],
      pagination: { page: 1, total: 1, totalPages: 1 },
    })
    .mockResolvedValue({
      requests: [],
      pagination: { page: 1, total: 0, totalPages: 0 },
    });
  reviewWorkspaceJoinRequest.mockResolvedValue({});
  vi.stubGlobal("confirm", vi.fn(() => true));
});

describe("WorkspaceJoinRequestsPanel", () => {
  it("shows actual pending data and refreshes the count after review", async () => {
    const onDataChanged = vi.fn();
    render(
      <WorkspaceJoinRequestsPanel
        accessToken="token"
        onDataChanged={onDataChanged}
        workspaceId="workspace-1"
      />,
    );

    expect(await screen.findByText("Sam Member")).toBeInTheDocument();
    expect(screen.getByText("Pending join requests").parentElement).toHaveTextContent("1");
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));

    await waitFor(() => {
      expect(reviewWorkspaceJoinRequest).toHaveBeenCalledWith(
        "token",
        "workspace-1",
        "request-1",
        { action: "APPROVE" },
      );
    });
    expect(onDataChanged).toHaveBeenCalledOnce();
    expect(await screen.findByText("No pending requests")).toBeInTheDocument();
    expect(getWorkspaceJoinRequests).toHaveBeenCalledTimes(2);
  });
});
