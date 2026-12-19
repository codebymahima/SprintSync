import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import TaskBoard from "./TaskBoard.jsx";
import { getProjectTasks, updateTaskStatus } from "./taskApi.js";

vi.mock("./taskApi.js", () => ({
  getProjectTasks: vi.fn(),
  updateTaskStatus: vi.fn(),
}));

afterEach(cleanup);

describe("TaskBoard", () => {
  beforeEach(() => {
    getProjectTasks.mockResolvedValue({
      tasks: [
        {
          id: "task-1",
          taskKey: "APP-1",
          title: "Build the board",
          priority: "HIGH",
          status: "TODO",
          storyPoints: 3,
          assignee: { name: "Riley" },
        },
      ],
      pagination: { totalPages: 1 },
    });
    updateTaskStatus.mockResolvedValue({});
  });

  it("groups tasks by status and sends permitted status updates", async () => {
    render(
      <TaskBoard
        accessToken="token"
        permissions={{ canUpdateTaskStatus: true }}
        projectId="project-1"
        readOnly={false}
      />,
    );

    expect(await screen.findByText("Build the board")).toBeInTheDocument();
    expect(screen.getByText("APP-1")).toBeInTheDocument();
    expect(screen.getByText("Riley")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Status for APP-1"), {
      target: { value: "IN_PROGRESS" },
    });
    await waitFor(() => {
      expect(updateTaskStatus).toHaveBeenCalledWith(
        "token",
        "task-1",
        "IN_PROGRESS",
      );
    });
    expect(
      screen.getByRole("region", { name: "IN PROGRESS tasks" }),
    ).toContainElement(screen.getByText("Build the board"));
  });

  it("does not expose status controls when the member cannot update tasks", async () => {
    render(
      <TaskBoard
        accessToken="token"
        permissions={{ canUpdateTaskStatus: false }}
        projectId="project-1"
        readOnly={false}
      />,
    );

    expect(await screen.findByText("Build the board")).toBeInTheDocument();
    expect(screen.queryByLabelText("Status for APP-1")).not.toBeInTheDocument();
  });
});
