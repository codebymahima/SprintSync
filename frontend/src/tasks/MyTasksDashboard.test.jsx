import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MyTasksDashboard from "./MyTasksDashboard.jsx";
import { getWorkspaceProjects } from "../projects/projectApi.js";
import { getProjectTasks } from "./taskApi.js";

vi.mock("../projects/projectApi.js", () => ({
  getWorkspaceProjects: vi.fn(),
}));
vi.mock("./taskApi.js", () => ({
  getProjectTasks: vi.fn(),
}));

describe("MyTasksDashboard", () => {
  beforeEach(() => {
    getWorkspaceProjects.mockResolvedValue({
      projects: [{ id: "project-1", key: "APP", name: "Application" }],
      pagination: { totalPages: 1 },
    });
    getProjectTasks.mockResolvedValue({
      tasks: [
        {
          id: "task-1",
          taskKey: "APP-7",
          title: "Review release notes",
          status: "IN_REVIEW",
          priority: "MEDIUM",
          updatedAt: "2026-12-19T10:00:00.000Z",
        },
      ],
      pagination: { totalPages: 1 },
    });
  });

  it("lists assigned tasks from accessible projects", async () => {
    render(
      <MemoryRouter>
        <MyTasksDashboard
          accessToken="token"
          userId="user-1"
          workspaces={[{ id: "workspace-1", name: "Product" }]}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Review release notes")).toBeInTheDocument();
    expect(screen.getByText("APP-7")).toBeInTheDocument();
    expect(screen.getByText(/Product \/ Application/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open project" })).toHaveAttribute(
      "href",
      "/app/projects/project-1?tab=backlog",
    );
    expect(getProjectTasks).toHaveBeenCalledWith(
      "token",
      "project-1",
      { page: 1, limit: 100, assigneeId: "user-1" },
    );
  });
});
