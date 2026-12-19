import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import AppShell from "./AppShell.jsx";

vi.mock("../notifications/NotificationCenter.jsx", () => ({
  default: () => <button type="button">Notifications</button>,
}));

describe("AppShell", () => {
  it("renders contextual navigation, workspace selection, and profile actions", () => {
    const onLogout = vi.fn();
    render(
      <MemoryRouter>
        <AppShell
          accessToken="token"
          navItems={[
            { label: "Overview", icon: "overview", to: "/app", active: true },
            {
              label: "Pending requests",
              icon: "requests",
              to: "/app/workspaces/workspace-1?tab=requests",
              badge: 2,
              badgeLabel: "pending requests",
            },
          ]}
          onLogout={onLogout}
          user={{ name: "Avery Example", email: "avery@example.test" }}
          workspaceId="workspace-1"
          workspaces={[{ id: "workspace-1", name: "Product team" }]}
        >
          <main>Workspace content</main>
        </AppShell>
      </MemoryRouter>,
    );

    expect(screen.getByRole("navigation", { name: "Workspace navigation" })).toHaveTextContent(
      "Overview",
    );
    expect(screen.getByRole("link", { name: "Pending requests, 2 pending requests" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Switch workspace" })).toHaveValue(
      "workspace-1",
    );
    fireEvent.click(screen.getByRole("button", { name: /Avery Example/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Log out" }));
    expect(onLogout).toHaveBeenCalledOnce();
  });
});
