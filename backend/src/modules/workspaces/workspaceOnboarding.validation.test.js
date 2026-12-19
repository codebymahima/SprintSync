import assert from "node:assert/strict";
import test from "node:test";
import Workspace from "./workspace.model.js";
import WorkspaceInvitation from "./workspaceInvitation.model.js";
import WorkspaceJoinRequest from "./workspaceJoinRequest.model.js";
import {
  normalizeInvitationEmail,
  normalizeJoinCode,
  parseCreateInvitation,
  parseInvitationToken,
  parseJoinCodeAction,
  parseJoinCodeInput,
  parseJoinRequestInput,
  parseJoinRequestReview,
  parseInvitationListQuery,
  parseJoinRequestListQuery,
} from "./workspaceOnboarding.validation.js";

test("invitation email is normalized and client privilege fields are discarded", () => {
  assert.deepEqual(
    parseCreateInvitation({
      invitedEmail: "  TEAMMATE@Example.com ",
      invitedBy: "attacker",
      initialWorkspaceRole: "ADMIN",
    }),
    { invitedEmail: "teammate@example.com" },
  );
  assert.equal(normalizeInvitationEmail(" Person@Example.com "), "person@example.com");
  assert.throws(() => normalizeInvitationEmail("invalid"), {
    statusCode: 400,
  });
});

test("invitation token validation accepts generated base64url-sized tokens only", () => {
  const token = "A".repeat(43);
  assert.equal(parseInvitationToken(token), token);
  assert.throws(() => parseInvitationToken("short"), { statusCode: 400 });
});

test("join codes normalize separators and reject malformed codes", () => {
  const code = "ab12-cd34-ef56";
  assert.equal(normalizeJoinCode(code), "AB12CD34EF56");
  assert.deepEqual(parseJoinCodeInput({ joinCode: code, userId: "ignored" }), {
    joinCode: "AB12CD34EF56",
  });
  assert.throws(() => normalizeJoinCode("invalid"), { statusCode: 404 });
});

test("join-code management accepts only explicit actions", () => {
  assert.deepEqual(parseJoinCodeAction({ action: "REGENERATE" }), {
    action: "REGENERATE",
  });
  assert.throws(() => parseJoinCodeAction({ action: "DELETE" }), {
    statusCode: 400,
  });
});

test("join request validation normalizes employee IDs and ignores user roles", () => {
  assert.deepEqual(
    parseJoinRequestInput({
      joinCode: "abcd-ef12-gh34",
      employeeId: " emp_01 ",
      userId: "untrusted",
      workspaceRole: "ADMIN",
    }),
    { joinCode: "ABCDEF12GH34", employeeId: "EMP_01" },
  );
  assert.throws(
    () =>
      parseJoinRequestInput({
        joinCode: "AB12CD34EF56",
        employeeId: "invalid employee id",
      }),
    { statusCode: 400 },
  );
});

test("review validation records optional rejection reasons only on rejection", () => {
  assert.deepEqual(
    parseJoinRequestReview({
      action: "REJECT",
      rejectionReason: "  Not a fit yet ",
    }),
    { action: "REJECT", rejectionReason: "Not a fit yet" },
  );
  assert.deepEqual(
    parseJoinRequestReview({ action: "APPROVE" }),
    { action: "APPROVE", rejectionReason: null },
  );
  assert.throws(
    () =>
      parseJoinRequestReview({
        action: "APPROVE",
        rejectionReason: "not allowed",
      }),
    { statusCode: 400 },
  );
  assert.throws(
    () =>
      parseJoinRequestReview({
        action: "REJECT",
        rejectionReason: "x".repeat(501),
      }),
    { statusCode: 400 },
  );
});

test("onboarding lists validate status filters and pagination", () => {
  assert.deepEqual(
    parseInvitationListQuery({ page: "2", limit: "20", status: "pending" }),
    { page: 2, limit: 20, status: "PENDING" },
  );
  assert.deepEqual(
    parseJoinRequestListQuery({ status: "cancelled" }),
    { page: 1, limit: 25, status: "CANCELLED" },
  );
  assert.throws(() => parseInvitationListQuery({ status: "APPROVED" }), {
    statusCode: 400,
  });
  assert.throws(() => parseJoinRequestListQuery({ status: "EXPIRED" }), {
    statusCode: 400,
  });
});

test("onboarding models index only active invite and pending request uniqueness", () => {
  const workspaceIndexes = Workspace.schema.indexes();
  const invitationIndexes = WorkspaceInvitation.schema.indexes();
  const requestIndexes = WorkspaceJoinRequest.schema.indexes();
  const joinCodeIndex = workspaceIndexes.find(
    ([keys]) => keys.joinCodeHash === 1,
  );
  const inviteIndex = invitationIndexes.find(
    ([keys]) => keys.workspaceId === 1 && keys.invitedEmail === 1,
  );
  const pendingRequestIndex = requestIndexes.find(
    ([keys]) => keys.workspaceId === 1 && keys.userId === 1,
  );
  const pendingEmployeeIndex = requestIndexes.find(
    ([keys]) => keys.workspaceId === 1 && keys.employeeId === 1,
  );

  assert.equal(joinCodeIndex[1].unique, true);
  assert.deepEqual(joinCodeIndex[1].partialFilterExpression, {
    joinCodeHash: { $type: "string" },
  });
  assert.equal(inviteIndex[1].unique, true);
  assert.deepEqual(inviteIndex[1].partialFilterExpression, {
    status: "PENDING",
  });
  assert.equal(pendingRequestIndex[1].unique, true);
  assert.deepEqual(pendingRequestIndex[1].partialFilterExpression, {
    status: "PENDING",
  });
  assert.equal(pendingEmployeeIndex[1].unique, true);
});
