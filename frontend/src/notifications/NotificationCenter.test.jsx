import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NotificationCenter from "./NotificationCenter.jsx";
import {
  getNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
} from "./notificationApi.js";

vi.mock("./notificationApi.js", () => ({
  getNotifications: vi.fn(),
  getUnreadNotificationCount: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  markNotificationRead: vi.fn(),
}));

const unreadNotification = {
  id: "notification-1",
  projectId: "project-1",
  title: "Task assigned",
  message: "You were assigned task AP-1.",
  type: "TASK_ASSIGNED",
  isRead: false,
  readAt: null,
  createdAt: "2026-12-20T00:00:00.000Z",
};

const readNotification = {
  ...unreadNotification,
  id: "notification-2",
  title: "Added to a project",
  isRead: true,
  readAt: "2026-12-19T00:00:00.000Z",
};

const workspaceJoinNotification = {
  ...unreadNotification,
  id: "notification-join-request",
  projectId: null,
  workspaceId: "workspace-1",
  type: "WORKSPACE_JOIN_REQUEST",
  title: "New workspace join request",
  message: "A user requested access.",
};

const notificationPage = {
  notifications: [unreadNotification, readNotification],
  pagination: { page: 1, limit: 10, total: 2, totalPages: 1 },
};

describe("NotificationCenter", () => {
  beforeEach(() => {
    getNotifications.mockResolvedValue(notificationPage);
    getUnreadNotificationCount
      .mockResolvedValueOnce({ unreadCount: 2 })
      .mockResolvedValue({ unreadCount: 1 });
    markNotificationRead.mockResolvedValue({
      notification: { ...unreadNotification, isRead: true, readAt: "2026-12-20T00:00:00.000Z" },
    });
    markAllNotificationsRead.mockResolvedValue({ modifiedCount: 1 });
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it("shows unread/read states and supports marking one or all as read", async () => {
    render(
      <MemoryRouter>
        <NotificationCenter accessToken="test-access-token" />
      </MemoryRouter>,
    );

    expect(await screen.findByText("2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /notifications/i }));
    expect(await screen.findByText("Task assigned")).toBeInTheDocument();
    expect(screen.getByText("Task assigned").closest("li")).toHaveClass(
      "is-unread",
    );
    expect(screen.getByText("Added to a project").closest("li")).toHaveClass(
      "is-read",
    );

    fireEvent.click(screen.getByRole("button", { name: "Mark read" }));
    await waitFor(() => {
      expect(markNotificationRead).toHaveBeenCalledWith(
        "test-access-token",
        unreadNotification.id,
      );
    });
    expect(await screen.findByRole("button", { name: "Mark all as read" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    await waitFor(() => {
      expect(markAllNotificationsRead).toHaveBeenCalledWith(
        "test-access-token",
      );
    });
    expect(screen.queryByText("1")).not.toBeInTheDocument();
  });

  it("cleans up the authenticated polling timer when unmounted", async () => {
    vi.useFakeTimers();
    const { unmount } = render(
      <MemoryRouter>
        <NotificationCenter accessToken="test-access-token" />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(1);
    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(45_000);
    });
    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(1);
  });

  it("links workspace join-request notifications to the pending requests view", async () => {
    getNotifications.mockResolvedValue({
      notifications: [workspaceJoinNotification],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    render(
      <MemoryRouter>
        <NotificationCenter accessToken="test-access-token" />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: /notifications/i }));
    const requestLink = await screen.findByRole("link", {
      name: /new workspace join request/i,
    });
    expect(requestLink).toHaveAttribute(
      "href",
      "/app/workspaces/workspace-1?tab=requests",
    );
  });
});
