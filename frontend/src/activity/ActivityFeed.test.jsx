import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ActivityFeed from "./ActivityFeed.jsx";
import { getProjectActivities } from "./activityApi.js";

vi.mock("./activityApi.js", () => ({
  getProjectActivities: vi.fn(),
}));

const activity = (id, description) => ({
  id,
  actorId: "actor-1",
  actor: { id: "actor-1", name: "Alex", avatar: null },
  action: "TASK_CREATED",
  entityType: "TASK",
  entityId: id,
  description,
  metadata: {},
  createdAt: "2026-12-20T00:00:00.000Z",
});

describe("ActivityFeed", () => {
  beforeEach(() => {
    getProjectActivities.mockResolvedValueOnce({
      activities: [activity("event-1", "Created task AP-1.")],
      pagination: { page: 1, limit: 20, total: 2, totalPages: 2 },
    });
    getProjectActivities.mockResolvedValueOnce({
      activities: [activity("event-2", "Changed task AP-2 status.")],
      pagination: { page: 2, limit: 20, total: 2, totalPages: 2 },
    });
  });

  it("renders activity actors and descriptions and loads the next page", async () => {
    render(
      <ActivityFeed
        accessToken="test-access-token"
        projectId="project-1"
      />,
    );

    expect(await screen.findByText("Created task AP-1.")).toBeInTheDocument();
    expect(screen.getByText("Alex")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Load more activity" }));
    expect(
      await screen.findByText("Changed task AP-2 status."),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(getProjectActivities).toHaveBeenLastCalledWith(
        "test-access-token",
        "project-1",
        { page: 2, limit: 20 },
      );
    });
  });
});
