import { cleanup, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import WorkspacePage from "./WorkspacePage.jsx";
import { getWorkspaceJoinRequests } from "../workspaces/workspaceApi.js";

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  getWorkspace: vi.fn(),
  getWorkspaceJoinRequests: vi.fn(),
  getWorkspaceMembers: vi.fn(),
  getWorkspaces: vi.fn(),
}));

vi.mock("../auth/useAuth.js", () => ({ useAuth: mocks.useAuth }));
vi.mock("../workspaces/workspaceApi.js", () => ({
  getWorkspace: mocks.getWorkspace,
  getWorkspaceJoinRequests: mocks.getWorkspaceJoinRequests,
  getWorkspaceMembers: mocks.getWorkspaceMembers,
  getWorkspaces: mocks.getWorkspaces,
  updateWorkspace: vi.fn(),
  updateWorkspaceMember: vi.fn(),
}));
vi.mock("../components/AppShell.jsx", () => ({
  default: ({ navItems, children }) => (
    <div>
      <nav aria-label="Workspace navigation">
        {navItems.map((item) => (
          <span key={item.label}>
            {item.label}
            {item.badge ? ` ${item.badge}` : ""}
          </span>
        ))}
      </nav>
      {children}
    </div>
  ),
}));
vi.mock("../projects/ProjectList.jsx", () => ({
  default: () => <div>Project list</div>,
}));
vi.mock("../workspaces/WorkspaceOnboardingAdmin.jsx", () => ({
  default: () => <div>Workspace administration</div>,
}));
vi.mock("../workspaces/WorkspaceJoinRequestsPanel.jsx", () => ({
  default: () => <div>Join requests view</div>,
}));

afterEach(cleanup);

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockClear());
  mocks.useAuth.mockReturnValue({
    accessToken: "token",
    logout: vi.fn(),
    user: { name: "Riley", email: "riley@example.test" },
  });
  mocks.getWorkspace.mockImplementation(async () => ({
    workspace: {
      id: "workspace-1",
      name: "Product team",
      description: "",
      status: "ACTIVE",
      slug: "product-team",
      employeeIdRequired: false,
      joinCodeEnabled: true,
      createdAt: "2025-01-01T00:00:00.000Z",
    },
    membership: { workspaceRole: "MEMBER" },
  }));
  mocks.getWorkspaces.mockResolvedValue({ workspaces: [] });
  mocks.getWorkspaceMembers.mockResolvedValue({
    members: [],
    pagination: { total: 1, totalPages: 1, page: 1 },
  });
  mocks.getWorkspaceJoinRequests.mockResolvedValue({
    requests: [],
    pagination: { total: 3, totalPages: 1, page: 1 },
  });
});

function renderWorkspacePage() {
  return render(
    <MemoryRouter initialEntries={["/app/workspaces/workspace-1"]}>
      <Routes>
        <Route
          element={<WorkspacePage />}
          path="/app/workspaces/:workspaceId"
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("WorkspacePage join-request visibility", () => {
  it("does not fetch or expose pending requests to a workspace member", async () => {
    renderWorkspacePage();

    expect(await screen.findByRole("heading", { name: "Product team" })).toBeInTheDocument();
    expect(screen.queryByText("Pending requests")).not.toBeInTheDocument();
    expect(getWorkspaceJoinRequests).not.toHaveBeenCalled();
  });

  it("shows the live request count only to a workspace admin", async () => {
    mocks.getWorkspace.mockImplementation(async () => ({
      workspace: {
        id: "workspace-1",
        name: "Product team",
        description: "",
        status: "ACTIVE",
        slug: "product-team",
        employeeIdRequired: false,
        joinCodeEnabled: true,
        createdAt: "2025-01-01T00:00:00.000Z",
      },
      membership: { workspaceRole: "ADMIN" },
    }));
    renderWorkspacePage();

    expect(await screen.findByText("Pending requests 3")).toBeInTheDocument();
    await waitFor(() => {
      expect(getWorkspaceJoinRequests).toHaveBeenCalledWith(
        "token",
        "workspace-1",
        1,
      );
    });
  });
});
