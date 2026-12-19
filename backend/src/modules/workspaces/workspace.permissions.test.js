import assert from "node:assert/strict";
import test from "node:test";
import AppError from "../auth/appError.js";
import {
  assertMembershipMutationAllowed,
  roleHasWorkspaceCapability,
  WORKSPACE_CAPABILITIES,
} from "./workspace.permissions.js";

const actor = "user-1";
const target = "user-2";

const mutation = ({
  actorRole = "OWNER",
  targetRole = "MEMBER",
  targetStatus = "ACTIVE",
  activeAdminCount = 1,
  update = { workspaceRole: "ADMIN" },
  actorUserId = actor,
  targetUserId = target,
} = {}) =>
  assertMembershipMutationAllowed({
    actorRole,
    actorUserId,
    targetRole,
    targetStatus,
    targetUserId,
    activeAdminCount,
    update,
  });

const assertAppError = (callback, statusCode) =>
  assert.throws(callback, (error) => {
    assert.ok(error instanceof AppError);
    assert.equal(error.statusCode, statusCode);
    return true;
  });

test("capabilities are assigned by backend membership role", () => {
  assert.equal(
    roleHasWorkspaceCapability("OWNER", WORKSPACE_CAPABILITIES.MANAGE_MEMBERS),
    true,
  );
  assert.equal(
    roleHasWorkspaceCapability("ADMIN", WORKSPACE_CAPABILITIES.MANAGE_MEMBERS),
    true,
  );
  assert.equal(
    roleHasWorkspaceCapability("MEMBER", WORKSPACE_CAPABILITIES.MANAGE_MEMBERS),
    false,
  );
});

test("members cannot perform administrative membership operations", () => {
  assertAppError(() => mutation({ actorRole: "MEMBER" }), 403);
});

test("admins cannot modify the protected owner membership", () => {
  assertAppError(
    () =>
      mutation({
        actorRole: "ADMIN",
        targetRole: "OWNER",
        update: { employeeId: "NEW-1" },
      }),
    403,
  );
});

test("owners cannot change their own protected role or status", () => {
  assertAppError(
    () =>
      mutation({
        targetRole: "OWNER",
        targetUserId: actor,
        update: { membershipStatus: "SUSPENDED" },
      }),
    403,
  );
});

test("self-promotion and role escalation to owner are rejected", () => {
  assertAppError(
    () =>
      mutation({
        actorRole: "ADMIN",
        targetRole: "MEMBER",
        targetUserId: actor,
      }),
    403,
  );
});

test("the last active admin cannot be demoted, suspended or removed", () => {
  for (const update of [
    { workspaceRole: "MEMBER" },
    { membershipStatus: "SUSPENDED" },
    { membershipStatus: "REMOVED" },
  ]) {
    assertAppError(
      () =>
        mutation({
          actorRole: "OWNER",
          targetRole: "ADMIN",
          activeAdminCount: 1,
          update,
        }),
      409,
    );
  }
});

test("authorized admins can promote members and demote another admin", () => {
  assert.doesNotThrow(() =>
    mutation({
      actorRole: "ADMIN",
      targetRole: "MEMBER",
      activeAdminCount: 1,
      update: { workspaceRole: "ADMIN" },
    }),
  );
  assert.doesNotThrow(() =>
    mutation({
      actorRole: "ADMIN",
      targetRole: "ADMIN",
      activeAdminCount: 2,
      update: { workspaceRole: "MEMBER" },
    }),
  );
});

test("only owner promotion can recover a workspace with no active admins", () => {
  assert.doesNotThrow(() =>
    mutation({
      actorRole: "OWNER",
      activeAdminCount: 0,
      update: { workspaceRole: "ADMIN" },
    }),
  );
  assert.doesNotThrow(() =>
    mutation({
      actorRole: "OWNER",
      targetRole: "ADMIN",
      targetStatus: "SUSPENDED",
      activeAdminCount: 0,
      update: { membershipStatus: "ACTIVE" },
    }),
  );
  assertAppError(
    () =>
      mutation({
        actorRole: "OWNER",
        targetStatus: "SUSPENDED",
        activeAdminCount: 0,
        update: { workspaceRole: "ADMIN" },
      }),
    409,
  );
  assert.doesNotThrow(() =>
    mutation({
      actorRole: "OWNER",
      targetStatus: "SUSPENDED",
      activeAdminCount: 0,
      update: { workspaceRole: "ADMIN", membershipStatus: "ACTIVE" },
    }),
  );
  assertAppError(
    () =>
      mutation({
        actorRole: "ADMIN",
        activeAdminCount: 0,
        update: { employeeId: "EMP-7" },
      }),
    409,
  );
});

test("removed memberships cannot be reactivated through the admin patch", () => {
  assertAppError(
    () =>
      mutation({
        targetStatus: "REMOVED",
        update: { membershipStatus: "ACTIVE" },
      }),
    409,
  );
});
