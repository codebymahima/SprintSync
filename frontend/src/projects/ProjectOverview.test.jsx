import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProjectOverview from "./ProjectOverview.jsx";
import { getProjectMeetings } from "../meetings/meetingApi.js";
import { getProjectSprints } from "../sprints/sprintApi.js";
import { getProjectTasks } from "../tasks/taskApi.js";

vi.mock("../meetings/meetingApi.js", () => ({
  getProjectMeetings: vi.fn(),
}));
vi.mock("../sprints/sprintApi.js", () => ({
  getProjectSprints: vi.fn(),
}));
vi.mock("../tasks/taskApi.js", () => ({
  getProjectTasks: vi.fn(),
}));
vi.mock("../activity/ActivityFeed.jsx", () => ({
  default: () => <div>Recent project activity</div>,
}));

describe("ProjectOverview", () => {
  beforeEach(() => {
    const counts = { TODO: 4, IN_PROGRESS: 2, IN_REVIEW: 1, DONE: 7 };
    getProjectTasks.mockImplementation((_token, _projectId, { status }) =>
      Promise.resolve({ tasks: [], pagination: { total: counts[status] } }),
    );
    getProjectSprints.mockResolvedValue({
      sprints: [{ id: "sprint-1", name: "Sprint 4" }],
    });
    getProjectMeetings.mockResolvedValue({
      meetings: [
        {
          id: "meeting-1",
          title: "Daily standup",
          scheduledAt: "2099-12-20T10:00:00.000Z",
        },
      ],
      pagination: { totalPages: 1 },
    });
  });

  it("uses existing project data and links to the board", async () => {
    const onNavigate = vi.fn();
    render(
      <ProjectOverview
        accessToken="token"
        memberCount={6}
        onNavigate={onNavigate}
        project={{ status: "ACTIVE" }}
        projectId="project-1"
      />,
    );

    expect(await screen.findByText("Sprint 4")).toBeInTheDocument();
    expect(screen.getAllByText("Daily standup")).toHaveLength(2);
    expect(screen.getByText("6")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open Scrum board" }));
    expect(onNavigate).toHaveBeenCalledWith("board");
  });
});
