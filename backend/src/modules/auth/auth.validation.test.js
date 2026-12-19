import assert from "node:assert/strict";
import test from "node:test";
import {
  parseLogin,
  parseProfileUpdate,
  parseRegistration,
} from "./auth.validation.js";

test("registration normalizes email and drops client-supplied privileges", () => {
  const parsed = parseRegistration({
    name: "  Yash Agrawal ",
    email: "  USER@Example.com ",
    password: "passphrase-123",
    role: "OWNER",
    workspaceId: "workspace-from-client",
  });

  assert.deepEqual(parsed, {
    name: "Yash Agrawal",
    email: "user@example.com",
    password: "passphrase-123",
  });
});

test("registration rejects short passwords and malformed email", () => {
  assert.throws(
    () =>
      parseRegistration({
        name: "User",
        email: "user@example.com",
        password: "short",
      }),
    { statusCode: 400 },
  );
  assert.throws(
    () =>
      parseRegistration({
        name: "User",
        email: "not-an-email",
        password: "passphrase-123",
      }),
    { statusCode: 400 },
  );
});

test("login accepts only normalized credentials", () => {
  assert.deepEqual(
    parseLogin({ email: " USER@Example.com ", password: "passphrase-123" }),
    { email: "user@example.com", password: "passphrase-123" },
  );
});

test("profile updates whitelist editable fields", () => {
  assert.deepEqual(
    parseProfileUpdate({
      name: "Updated Name",
      workspaceRole: "ADMIN",
      isActive: false,
    }),
    { name: "Updated Name" },
  );
  assert.throws(
    () => parseProfileUpdate({ workspaceRole: "ADMIN" }),
    { statusCode: 400 },
  );
});
