import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import LandingPage from "./LandingPage.jsx";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));

vi.mock("../auth/useAuth.js", () => ({ useAuth: useAuthMock }));

afterEach(cleanup);

describe("LandingPage", () => {
  it("keeps the public landing page and both auth actions available to signed-out users", () => {
    useAuthMock.mockReturnValue({ isLoading: false, user: null });
    render(
      <MemoryRouter initialEntries={["/"]}>
        <LandingPage />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", {
        name: "Make every sprint move your team forward.",
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /get started|sign up/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: /log in/i }).length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: /everything your team needs/i })).toBeInTheDocument();
    expect(screen.getAllByRole("article")).toHaveLength(6);
  });

  it("gives authenticated users a direct dashboard action", () => {
    useAuthMock.mockReturnValue({
      isLoading: false,
      user: { name: "Avery" },
    });
    render(
      <MemoryRouter initialEntries={["/"]}>
        <LandingPage />
      </MemoryRouter>,
    );

    expect(screen.getAllByRole("link", { name: "Open dashboard" })).toHaveLength(2);
    expect(screen.queryByRole("link", { name: "Sign up" })).not.toBeInTheDocument();
  });
});
