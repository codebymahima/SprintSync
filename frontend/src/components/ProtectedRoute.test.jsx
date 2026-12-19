import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import ProtectedRoute from "./ProtectedRoute.jsx";

const authState = vi.hoisted(() => ({ isLoading: false, user: null }));

vi.mock("../auth/useAuth.js", () => ({
  useAuth: () => authState,
}));

afterEach(cleanup);

function renderProtectedRoute() {
  return render(
    <MemoryRouter initialEntries={["/app"]}>
      <Routes>
        <Route
          element={
            <ProtectedRoute>
              <p>Private dashboard</p>
            </ProtectedRoute>
          }
          path="/app"
        />
        <Route element={<p>Login page</p>} path="/login" />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ProtectedRoute", () => {
  it("waits while restoring a session and redirects signed-out users", () => {
    authState.isLoading = true;
    authState.user = null;
    renderProtectedRoute();
    expect(screen.getByText("Restoring your session…")).toBeInTheDocument();

    cleanup();
    authState.isLoading = false;
    renderProtectedRoute();
    expect(screen.getByText("Login page")).toBeInTheDocument();
    expect(screen.queryByText("Private dashboard")).not.toBeInTheDocument();
  });

  it("renders protected content only when the authenticated user exists", () => {
    authState.isLoading = false;
    authState.user = { id: "user-1" };
    renderProtectedRoute();
    expect(screen.getByText("Private dashboard")).toBeInTheDocument();
  });
});
