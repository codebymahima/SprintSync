import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuthPage from "./AuthPage.jsx";

const { loginMock, registerMock } = vi.hoisted(() => ({
  loginMock: vi.fn(),
  registerMock: vi.fn(),
}));

vi.mock("../auth/useAuth.js", () => ({
  useAuth: () => ({ login: loginMock, register: registerMock }),
}));

afterEach(cleanup);

beforeEach(() => {
  loginMock.mockReset();
  registerMock.mockReset();
});

function renderAuthPage(mode, initialPath = `/${mode}`) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route element={<AuthPage mode={mode} />} path={`/${mode}`} />
        <Route element={<p>Protected workspace</p>} path="/app" />
      </Routes>
    </MemoryRouter>,
  );
}

describe("AuthPage", () => {
  it("submits login credentials and navigates to the protected app", async () => {
    loginMock.mockResolvedValue(undefined);
    renderAuthPage("login");

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "member@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "example-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByText("Protected workspace")).toBeInTheDocument();
    expect(loginMock).toHaveBeenCalledWith({
      email: "member@example.test",
      password: "example-password",
    });
  });

  it("shows login failures and submits only the signup form's public fields", async () => {
    loginMock.mockRejectedValue(new Error("Email or password is incorrect"));
    renderAuthPage("login");
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "member@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "wrong-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Email or password is incorrect",
    );

    cleanup();
    registerMock.mockResolvedValue(undefined);
    renderAuthPage("signup");
    fireEvent.change(screen.getByLabelText("Full name"), {
      target: { value: "New Member" },
    });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "new@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "valid-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => {
      expect(registerMock).toHaveBeenCalledWith({
        name: "New Member",
        email: "new@example.test",
        password: "valid-password",
      });
    });
  });

  it("allows the password to be shown and hidden", () => {
    renderAuthPage("login");
    const password = screen.getByLabelText("Password");

    expect(password).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(password).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(password).toHaveAttribute("type", "password");
  });
});
