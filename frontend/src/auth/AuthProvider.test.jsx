import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "./AuthProvider.jsx";
import { useAuth } from "./useAuth.js";
import { apiRequest } from "./api.js";

vi.mock("./api.js", () => ({
  apiRequest: vi.fn(),
}));

afterEach(cleanup);

beforeEach(() => {
  apiRequest.mockReset();
  apiRequest.mockImplementation((path) => {
    if (path === "/auth/refresh") {
      return Promise.resolve({
        accessToken: "refresh-token",
        user: { id: "user-1", name: "Member" },
      });
    }
    if (path === "/auth/login") {
      return Promise.resolve({
        accessToken: "login-token",
        user: { id: "user-1", name: "Member" },
      });
    }
    if (path === "/auth/logout") {
      return Promise.resolve(null);
    }
    return Promise.resolve({
      accessToken: "register-token",
      user: { id: "user-2", name: "New member" },
    });
  });
});

function AuthProbe() {
  const { accessToken, login, logout, register, user } = useAuth();
  const [logoutError, setLogoutError] = useState("");
  const logoutWithErrorHandling = async () => {
    try {
      await logout();
    } catch (error) {
      setLogoutError(error.message);
    }
  };
  return (
    <section>
      <span data-testid="auth-user">{user?.name ?? "Signed out"}</span>
      <span data-testid="auth-token">{accessToken ?? "No access token"}</span>
      <span data-testid="auth-error">{logoutError}</span>
      <button onClick={() => login({ email: "member@example.test", password: "pass" })} type="button">
        Login
      </button>
      <button onClick={() => register({ name: "New member", email: "new@example.test", password: "pass" })} type="button">
        Register
      </button>
      <button onClick={logoutWithErrorHandling} type="button">Logout</button>
    </section>
  );
}

describe("AuthProvider", () => {
  it("restores, authenticates, and clears the user only after logout succeeds", async () => {
    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );

    expect(await screen.findByText("Member")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Login" }));
    await waitFor(() => {
      expect(screen.getByTestId("auth-token")).toHaveTextContent("login-token");
    });
    fireEvent.click(screen.getByRole("button", { name: "Logout" }));
    await waitFor(() => {
      expect(screen.getByTestId("auth-user")).toHaveTextContent("Signed out");
    });
    expect(apiRequest).toHaveBeenCalledWith("/auth/logout", { method: "POST" });
  });

  it("keeps the existing session when the logout request fails", async () => {
    apiRequest.mockImplementation((path) => {
      if (path === "/auth/refresh") {
        return Promise.resolve({
          accessToken: "refresh-token",
          user: { id: "user-1", name: "Member" },
        });
      }
      if (path === "/auth/logout") {
        return Promise.reject(new Error("Logout unavailable"));
      }
      return Promise.resolve({ accessToken: "token", user: { id: "user-1", name: "Member" } });
    });
    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );

    expect(await screen.findByText("Member")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Logout" }));
    expect(await screen.findByText("Logout unavailable")).toBeInTheDocument();
    expect(screen.getByTestId("auth-user")).toHaveTextContent("Member");
    expect(screen.getByTestId("auth-token")).toHaveTextContent("refresh-token");
  });
});
