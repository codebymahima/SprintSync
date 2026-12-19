import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import mongoose from "mongoose";
import app from "../../app.js";
import connectDB from "../../config/db.js";
import AuthSession from "../auth/authSession.model.js";
import { createAccessToken } from "../auth/auth.service.js";
import User from "../auth/user.model.js";
import {
  createOrRejoinWorkspaceMembership,
} from "./workspace.service.js";
import Workspace from "./workspace.model.js";
import WorkspaceMembership from "./workspaceMembership.model.js";
import WorkspaceInvitation from "./workspaceInvitation.model.js";
import WorkspaceJoinRequest from "./workspaceJoinRequest.model.js";
import Project from "../projects/project.model.js";
import ProjectMembership from "../projects/projectMembership.model.js";
import ProjectInvitation from "../projects/projectInvitation.model.js";
import Task from "../tasks/task.model.js";
import Sprint from "../sprints/sprint.model.js";
import Meeting from "../meetings/meeting.model.js";
import MeetingUpdate from "../meetings/meetingUpdate.model.js";
import ActivityLog from "../activity/activityLog.model.js";
import Notification from "../notifications/notification.model.js";

const configuredTestUri = process.env.WORKSPACE_TEST_MONGODB_URI;
const testOnlySecret = "phase3-integration-only-secret-at-least-32-bytes";
const runId = randomUUID().replace(/-/g, "");
const isolatedDatabasePrefix = "sprints_sync_phase3_test_";

const createIsolatedUri = (uri) => {
  const parsed = new URL(uri);
  const configuredDatabase = decodeURIComponent(
    parsed.pathname.replace(/^\/+/, "").split("/")[0] || "",
  );
  if (!configuredDatabase.startsWith(isolatedDatabasePrefix)) {
    throw new Error(
      `WORKSPACE_TEST_MONGODB_URI must target a database prefixed with ${isolatedDatabasePrefix}`,
    );
  }
  parsed.pathname = `/${isolatedDatabasePrefix}${runId}`;
  return parsed;
};

const createTestUser = async (name) => {
  const user = await User.create({
    name,
    email: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${runId}@example.test`,
    passwordHash: "integration-test-only",
  });
  const session = await AuthSession.create({
    userId: user._id,
    tokenHash: randomUUID(),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });
  return {
    user,
    token: createAccessToken(user._id, session._id),
  };
};

const request = async (
  baseUrl,
  path,
  { method = "GET", token, cookie, body } = {},
) => {
  const headers = { Accept: "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (cookie) {
    headers.Cookie = cookie;
  }
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = response.status === 204 ? "" : await response.text();
  return {
    status: response.status,
    payload: text ? JSON.parse(text) : null,
    setCookie: response.headers.get("set-cookie"),
  };
};

const refreshCookie = (response) =>
  response.setCookie?.split(";", 1)[0] ?? null;

test(
  "workspace API integration uses an isolated MongoDB test database",
  {
    skip: configuredTestUri
      ? false
      : "WORKSPACE_TEST_MONGODB_URI is not configured for the isolated integration database",
  },
  async (t) => {
    const originalSecret = process.env.JWT_ACCESS_SECRET;
    const originalMongoUri = process.env.MONGODB_URI;
    const isolatedUri = createIsolatedUri(configuredTestUri);
    let server;
    let baseUrl;
    let owner;
    let outsider;
    let adminA;
    let adminB;
    let memberC;
    let memberD;
    let workspaceA;
    let workspaceB;
    let workspaceBJoinCode;
    let phase4Invitee;
    let phase4InvitationToken;
    let phase4InvitationId;
    let phase4OldJoinCode;
    let phase4Requester;
    let phase4JoinRequestId;
    let adminAMembership;
    let adminBMembership;
    let memberCMembership;
    let memberDMembership;

    try {
      process.env.JWT_ACCESS_SECRET = testOnlySecret;
      process.env.MONGODB_URI = isolatedUri.toString();
      await connectDB();
      await Promise.all([
        User.init(),
        AuthSession.init(),
        Workspace.init(),
        WorkspaceMembership.init(),
        WorkspaceInvitation.init(),
        WorkspaceJoinRequest.init(),
        Project.init(),
        ProjectMembership.init(),
        ProjectInvitation.init(),
        Task.init(),
        Sprint.init(),
        Meeting.init(),
        MeetingUpdate.init(),
        ActivityLog.init(),
        Notification.init(),
      ]);
      server = app.listen(0, "127.0.0.1");
      await new Promise((resolve, reject) => {
        server.once("listening", resolve);
        server.once("error", reject);
      });
      baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

      owner = await createTestUser("Phase 3 Owner");
      outsider = await createTestUser("Phase 3 Outsider");
      adminA = await createTestUser("Phase 3 Admin A");
      adminB = await createTestUser("Phase 3 Admin B");
      memberC = await createTestUser("Phase 3 Member C");
      memberD = await createTestUser("Phase 3 Member D");

      await t.test("authentication API registers, rotates, and revokes sessions", async () => {
        const credentials = {
          name: "API Auth User",
          email: `api-auth-${runId}@example.test`,
          password: "integration-password-123",
          workspaceRole: "OWNER",
        };
        const registered = await request(baseUrl, "/auth/register", {
          method: "POST",
          body: credentials,
        });
        assert.equal(registered.status, 201);
        assert.equal(registered.payload.data.user.email, credentials.email);
        assert.equal(registered.payload.data.user.workspaceRole, undefined);
        assert.equal(registered.payload.data.refreshToken, undefined);
        assert.equal(registered.payload.data.accessToken.length > 0, true);
        const originalCookie = refreshCookie(registered);
        assert.match(originalCookie, /^sprints_sync_refresh=/);
        assert.match(registered.setCookie, /HttpOnly/i);

        const currentUser = await request(baseUrl, "/auth/me", {
          token: registered.payload.data.accessToken,
        });
        assert.equal(currentUser.status, 200);
        assert.equal(currentUser.payload.data.user.email, credentials.email);
        assert.equal(currentUser.payload.data.user.passwordHash, undefined);

        const badLogin = await request(baseUrl, "/auth/login", {
          method: "POST",
          body: { email: credentials.email, password: "incorrect-password" },
        });
        assert.equal(badLogin.status, 401);
        const login = await request(baseUrl, "/auth/login", {
          method: "POST",
          body: {
            email: credentials.email,
            password: credentials.password,
          },
        });
        assert.equal(login.status, 200);
        assert.ok(refreshCookie(login));

        const refreshed = await request(baseUrl, "/auth/refresh", {
          method: "POST",
          cookie: originalCookie,
        });
        assert.equal(refreshed.status, 200);
        const rotatedCookie = refreshCookie(refreshed);
        assert.ok(rotatedCookie);

        const replayed = await request(baseUrl, "/auth/refresh", {
          method: "POST",
          cookie: originalCookie,
        });
        assert.equal(replayed.status, 401);

        const loggedOut = await request(baseUrl, "/auth/logout", {
          method: "POST",
          cookie: rotatedCookie,
        });
        assert.equal(loggedOut.status, 204);
        const revokedRefresh = await request(baseUrl, "/auth/refresh", {
          method: "POST",
          cookie: rotatedCookie,
        });
        assert.equal(revokedRefresh.status, 401);
        const protectedWithoutToken = await request(baseUrl, "/auth/me");
        assert.equal(protectedWithoutToken.status, 401);
      });

      await t.test("unauthenticated workspace creation is rejected", async () => {
        const response = await request(baseUrl, "/workspaces", {
          method: "POST",
          body: { name: "Unauthorized" },
        });
        assert.equal(response.status, 401);
      });

      await t.test("creator becomes protected active owner", async () => {
        const response = await request(baseUrl, "/workspaces", {
          method: "POST",
          token: owner.token,
          body: {
            name: "Northstar Team",
            ownerId: outsider.user._id,
            workspaceRole: "ADMIN",
          },
        });
        assert.equal(response.status, 201);
        workspaceA = response.payload.data.workspace;
        assert.equal(workspaceA.ownerId, owner.user._id.toString());
        assert.equal(workspaceA.slug, "northstar-team");
        assert.equal(response.payload.data.membership.workspaceRole, "OWNER");
        assert.equal(
          response.payload.data.membership.membershipStatus,
          "ACTIVE",
        );
      });

      await t.test("concurrent duplicate names receive distinct slugs", async () => {
        const create = () =>
          request(baseUrl, "/workspaces", {
            method: "POST",
            token: owner.token,
            body: { name: "Concurrent Workspace" },
          });
        const responses = await Promise.all([create(), create()]);
        assert.deepEqual(
          responses.map((response) => response.status),
          [201, 201],
        );
        assert.notEqual(
          responses[0].payload.data.workspace.slug,
          responses[1].payload.data.workspace.slug,
        );
      });

      await t.test("employee ID requirement validates the owner", async () => {
        const invalid = await request(baseUrl, "/workspaces", {
          method: "POST",
          token: owner.token,
          body: { name: "Required IDs", employeeIdRequired: true },
        });
        assert.equal(invalid.status, 400);
        const created = await request(baseUrl, "/workspaces", {
          method: "POST",
          token: owner.token,
          body: {
            name: "Operations Team",
            employeeIdRequired: true,
            employeeId: "EMP-OWNER",
          },
        });
        assert.equal(created.status, 201);
        workspaceB = created.payload.data.workspace;
        assert.equal(workspaceB.employeeIdRequired, true);
      });

      await t.test("users can list all active memberships", async () => {
        const response = await request(baseUrl, "/workspaces", {
          token: owner.token,
        });
        assert.equal(response.status, 200);
        assert.ok(
          response.payload.data.workspaces.some(
            (workspace) => workspace.id === workspaceA.id,
          ),
        );
        assert.ok(
          response.payload.data.workspaces.some(
            (workspace) => workspace.id === workspaceB.id,
          ),
        );
      });

      await t.test("nonmembers cannot access workspace details", async () => {
        const response = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}`,
          { token: outsider.token },
        );
        assert.equal(response.status, 404);
      });

      await t.test("active member can read a safe member directory", async () => {
        const response = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/members`,
          { token: owner.token },
        );
        assert.equal(response.status, 200);
        assert.equal(response.payload.data.members[0].user.name, owner.user.name);
        assert.equal(
          Object.hasOwn(response.payload.data.members[0].user, "passwordHash"),
          false,
        );
        assert.equal(
          Object.hasOwn(response.payload.data.members[0], "tokenHash"),
          false,
        );
      });

      await t.test("membership records support independent workspace IDs", async () => {
        adminAMembership = await createOrRejoinWorkspaceMembership({
          workspaceId: workspaceA.id,
          userId: adminA.user._id,
          employeeId: "emp-01",
        });
        const sameUserElsewhere = await createOrRejoinWorkspaceMembership({
          workspaceId: workspaceB.id,
          userId: adminA.user._id,
          employeeId: "EMP-99",
        });
        assert.equal(adminAMembership.employeeId, "EMP-01");
        assert.equal(sameUserElsewhere.employeeId, "EMP-99");
      });

      await t.test("employee IDs are unique inside a workspace", async () => {
        const duplicateIdUser = await createTestUser("Duplicate ID User");
        await assert.rejects(
          createOrRejoinWorkspaceMembership({
            workspaceId: workspaceA.id,
            userId: duplicateIdUser.user._id,
            employeeId: "EMP-01",
          }),
          { statusCode: 409 },
        );
      });

      await t.test("the same employee ID is valid in another workspace", async () => {
        const sameIdInOtherWorkspace = await createOrRejoinWorkspaceMembership({
          workspaceId: workspaceB.id,
          userId: adminB.user._id,
          employeeId: "EMP-01",
        });
        assert.equal(sameIdInOtherWorkspace.employeeId, "EMP-01");
      });

      await t.test("duplicate membership is prevented", async () => {
        await assert.rejects(
          createOrRejoinWorkspaceMembership({
            workspaceId: workspaceA.id,
            userId: adminA.user._id,
            employeeId: "EMP-02",
          }),
          { statusCode: 409 },
        );
        assert.equal(
          await WorkspaceMembership.countDocuments({
            workspaceId: workspaceA.id,
            userId: adminA.user._id,
          }),
          1,
        );
      });

      memberCMembership = await createOrRejoinWorkspaceMembership({
        workspaceId: workspaceA.id,
        userId: memberC.user._id,
        employeeId: "EMP-03",
      });
      memberDMembership = await createOrRejoinWorkspaceMembership({
        workspaceId: workspaceA.id,
        userId: memberD.user._id,
        employeeId: "EMP-04",
      });

      await t.test("members cannot perform administrative operations", async () => {
        const response = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/members/${memberCMembership._id}`,
          {
            method: "PATCH",
            token: memberC.token,
            body: { workspaceRole: "ADMIN" },
          },
        );
        assert.equal(response.status, 403);
      });

      await t.test("unrelated users cannot change workspace memberships", async () => {
        const response = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/members/${memberCMembership._id}`,
          {
            method: "PATCH",
            token: outsider.token,
            body: { workspaceRole: "ADMIN" },
          },
        );
        assert.equal(response.status, 404);
      });

      await t.test("owner can recover initial adminless workspace", async () => {
        const response = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/members/${adminAMembership._id}`,
          {
            method: "PATCH",
            token: owner.token,
            body: { workspaceRole: "ADMIN" },
          },
        );
        assert.equal(response.status, 200);
        assert.equal(response.payload.data.membership.workspaceRole, "ADMIN");
      });

      await t.test("admins can update settings but members cannot", async () => {
        const denied = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}`,
          {
            method: "PATCH",
            token: memberC.token,
            body: { description: "Not authorized" },
          },
        );
        assert.equal(denied.status, 403);
        const updated = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}`,
          {
            method: "PATCH",
            token: adminA.token,
            body: { description: "Updated by workspace admin" },
          },
        );
        assert.equal(updated.status, 200);
        assert.equal(
          updated.payload.data.workspace.description,
          "Updated by workspace admin",
        );
      });

      await t.test("last active admin cannot be demoted", async () => {
        const response = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/members/${adminAMembership._id}`,
          {
            method: "PATCH",
            token: owner.token,
            body: { workspaceRole: "MEMBER" },
          },
        );
        assert.equal(response.status, 409);
      });

      await t.test("last active admin cannot be suspended or removed", async () => {
        for (const membershipStatus of ["SUSPENDED", "REMOVED"]) {
          const response = await request(
            baseUrl,
            `/workspaces/${workspaceA.id}/members/${adminAMembership._id}`,
            {
              method: "PATCH",
              token: owner.token,
              body: { membershipStatus },
            },
          );
          assert.equal(response.status, 409);
        }
      });

      await t.test("owner can add another active admin through role promotion", async () => {
        const created = await createOrRejoinWorkspaceMembership({
          workspaceId: workspaceA.id,
          userId: adminB.user._id,
          employeeId: "EMP-05",
        });
        adminBMembership = created;
        const response = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/members/${created._id}`,
          {
            method: "PATCH",
            token: owner.token,
            body: { workspaceRole: "ADMIN" },
          },
        );
        assert.equal(response.status, 200);
      });

      await t.test("admins cannot modify the protected owner membership", async () => {
        const ownerMembership = await WorkspaceMembership.findOne({
          workspaceId: workspaceA.id,
          userId: owner.user._id,
        });
        const response = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/members/${ownerMembership._id}`,
          {
            method: "PATCH",
            token: adminA.token,
            body: { membershipStatus: "SUSPENDED" },
          },
        );
        assert.equal(response.status, 403);
      });

      await t.test("eligible admin can promote a member", async () => {
        const response = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/members/${memberCMembership._id}`,
          {
            method: "PATCH",
            token: adminA.token,
            body: { workspaceRole: "ADMIN" },
          },
        );
        assert.equal(response.status, 200);
        assert.equal(response.payload.data.membership.workspaceRole, "ADMIN");
      });

      await t.test("eligible admin can demote another admin", async () => {
        const response = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/members/${adminBMembership._id}`,
          {
            method: "PATCH",
            token: adminA.token,
            body: { workspaceRole: "MEMBER" },
          },
        );
        assert.equal(response.status, 200);
        assert.equal(response.payload.data.membership.workspaceRole, "MEMBER");
      });

      await t.test("workspace member IDs cannot cross tenant boundaries", async () => {
        const foreignMembership = await WorkspaceMembership.findOne({
          workspaceId: workspaceB.id,
          userId: adminB.user._id,
        });
        const response = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/members/${foreignMembership._id}`,
          {
            method: "PATCH",
            token: owner.token,
            body: { workspaceRole: "ADMIN" },
          },
        );
        assert.equal(response.status, 404);
        assert.equal(foreignMembership.workspaceRole, "MEMBER");
      });

      await t.test("suspended members cannot access workspace details", async () => {
        const suspended = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/members/${memberCMembership._id}`,
          {
            method: "PATCH",
            token: owner.token,
            body: { membershipStatus: "SUSPENDED" },
          },
        );
        assert.equal(suspended.status, 200);
        const response = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}`,
          { token: memberC.token },
        );
        assert.equal(response.status, 404);
      });

      await t.test("suspended membership can be reactivated", async () => {
        const response = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/members/${memberCMembership._id}`,
          {
            method: "PATCH",
            token: owner.token,
            body: { membershipStatus: "ACTIVE" },
          },
        );
        assert.equal(response.status, 200);
        assert.equal(
          response.payload.data.membership.membershipStatus,
          "ACTIVE",
        );
      });

      await t.test("removal preserves both membership and global user", async () => {
        const response = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/members/${memberDMembership._id}`,
          {
            method: "PATCH",
            token: owner.token,
            body: { membershipStatus: "REMOVED" },
          },
        );
        assert.equal(response.status, 200);
        const savedMembership = await WorkspaceMembership.findById(
          memberDMembership._id,
        );
        assert.equal(savedMembership.membershipStatus, "REMOVED");
        assert.ok(savedMembership.removedAt);
        assert.ok(await User.exists({ _id: memberD.user._id }));
        const access = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}`,
          { token: memberD.token },
        );
        assert.equal(access.status, 404);
      });

      await t.test("rejoining reuses membership and retains removal date", async () => {
        const previous = await WorkspaceMembership.findById(memberDMembership._id);
        const rejoined = await createOrRejoinWorkspaceMembership({
          workspaceId: workspaceA.id,
          userId: memberD.user._id,
          employeeId: "EMP-44",
        });
        assert.equal(rejoined._id.toString(), previous._id.toString());
        assert.equal(rejoined.workspaceRole, "MEMBER");
        assert.equal(rejoined.membershipStatus, "ACTIVE");
        assert.equal(rejoined.removedAt.getTime(), previous.removedAt.getTime());
      });

      await t.test("owner IDs and roles cannot be assigned by request data", async () => {
        const response = await request(baseUrl, "/workspaces", {
          method: "POST",
          token: outsider.token,
          body: {
            name: "Untrusted Role Test",
            ownerId: owner.user._id,
            userId: owner.user._id,
            workspaceRole: "OWNER",
          },
        });
        assert.equal(response.status, 201);
        assert.equal(
          response.payload.data.workspace.ownerId,
          outsider.user._id.toString(),
        );
        assert.equal(response.payload.data.membership.workspaceRole, "OWNER");
      });

      await t.test("invalid workspace IDs are rejected", async () => {
        const response = await request(baseUrl, "/workspaces/not-an-id", {
          token: owner.token,
        });
        assert.equal(response.status, 400);
      });

      await t.test("workspace admin can issue a member-only invitation", async () => {
        const invitee = await createTestUser("Phase 4 Invitee");
        const denied = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/invitations`,
          {
            method: "POST",
            token: memberD.token,
            body: { invitedEmail: "new-person@example.test" },
          },
        );
        assert.equal(denied.status, 403);

        const response = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/invitations`,
          {
            method: "POST",
            token: owner.token,
            body: {
              invitedEmail: invitee.user.email.toUpperCase(),
              initialWorkspaceRole: "ADMIN",
              invitedBy: outsider.user._id,
            },
          },
        );
        assert.equal(response.status, 201);
        const invitation = response.payload.data.invitation;
        const rawToken = response.payload.data.invitationToken;
        const saved = await WorkspaceInvitation.findById(invitation.id)
          .select("+tokenHash")
          .lean();
        assert.equal(invitation.invitedEmail, invitee.user.email);
        assert.equal(invitation.initialWorkspaceRole, "MEMBER");
        assert.equal(invitation.status, "PENDING");
        assert.ok(rawToken);
        assert.notEqual(saved.tokenHash, rawToken);
        assert.equal(Object.hasOwn(invitation, "tokenHash"), false);
        assert.equal(Object.hasOwn(response.payload.data, "tokenHash"), false);
        phase4Invitee = invitee;
        phase4InvitationToken = rawToken;
        phase4InvitationId = invitation.id;
      });

      await t.test("duplicate active invitation is rejected", async () => {
        const invitee = phase4Invitee;
        const response = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/invitations`,
          {
            method: "POST",
            token: owner.token,
            body: { invitedEmail: invitee.user.email },
          },
        );
        assert.equal(response.status, 409);

        const alreadyMember = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/invitations`,
          {
            method: "POST",
            token: owner.token,
            body: { invitedEmail: phase4Invitee.user.email },
          },
        );
        assert.equal(alreadyMember.status, 409);
      });

      await t.test("invitation preview identifies email mismatch without joining", async () => {
        const response = await request(
          baseUrl,
          `/invitations/workspace/${phase4InvitationToken}/preview`,
          { method: "POST", token: memberD.token },
        );
        assert.equal(response.status, 200);
        assert.equal(response.payload.data.emailMatches, false);
        assert.equal(
          (
            await request(
              baseUrl,
              `/invitations/workspace/${phase4InvitationToken}/accept`,
              {
                method: "POST",
                token: memberD.token,
                body: {},
              },
            )
          ).status,
          403,
        );
        assert.equal(
          await WorkspaceMembership.countDocuments({
            workspaceId: workspaceA.id,
            userId: phase4Invitee.user._id,
          }),
          0,
        );
      });

      await t.test("matching invitee explicitly accepts as MEMBER", async () => {
        const response = await request(
          baseUrl,
          `/invitations/workspace/${phase4InvitationToken}/accept`,
          {
            method: "POST",
            token: phase4Invitee.token,
            body: { workspaceRole: "ADMIN", employeeId: "INV-001" },
          },
        );
        assert.equal(response.status, 200);
        assert.equal(response.payload.data.membership.workspaceRole, "MEMBER");
        assert.equal(
          response.payload.data.membership.membershipStatus,
          "ACTIVE",
        );
        assert.equal(
          await WorkspaceMembership.countDocuments({
            workspaceId: workspaceA.id,
            userId: phase4Invitee.user._id,
          }),
          1,
        );
        assert.equal(
          (await WorkspaceInvitation.findById(
            phase4InvitationId,
          )).status,
          "ACCEPTED",
        );
      });

      await t.test("revoked and expired invitations cannot be accepted", async () => {
        const revokedUser = await createTestUser("Phase 4 Revoked Invitee");
        const revoked = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/invitations`,
          {
            method: "POST",
            token: owner.token,
            body: { invitedEmail: revokedUser.user.email },
          },
        );
        const revokedId = revoked.payload.data.invitation.id;
        const revokedToken = revoked.payload.data.invitationToken;
        assert.equal(
          (
            await request(
              baseUrl,
              `/workspaces/${workspaceA.id}/invitations/${revokedId}/revoke`,
              { method: "POST", token: owner.token },
            )
          ).status,
          200,
        );
        assert.equal(
          (
            await request(
              baseUrl,
              `/invitations/workspace/${revokedToken}/accept`,
              { method: "POST", token: revokedUser.token },
            )
          ).status,
          404,
        );

        const expiredUser = await createTestUser("Phase 4 Expired Invitee");
        const expired = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/invitations`,
          {
            method: "POST",
            token: owner.token,
            body: { invitedEmail: expiredUser.user.email },
          },
        );
        const expiredInvitation = expired.payload.data.invitation;
        const expiredToken = expired.payload.data.invitationToken;
        await WorkspaceInvitation.updateOne(
          { _id: expiredInvitation.id },
          { $set: { expiresAt: new Date(Date.now() - 1000) } },
        );
        assert.equal(
          (
            await request(
              baseUrl,
              `/invitations/workspace/${expiredToken}/accept`,
              { method: "POST", token: expiredUser.token },
            )
          ).status,
          404,
        );
        const expiredList = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/invitations?status=EXPIRED`,
          { token: owner.token },
        );
        assert.ok(
          expiredList.payload.data.invitations.some(
            (item) => item.id === expiredInvitation.id && item.status === "EXPIRED",
          ),
        );
      });

      await t.test("join-code management stores only a hash and restricts members", async () => {
        const denied = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/join-code`,
          {
            method: "PATCH",
            token: memberD.token,
            body: { action: "ENABLE" },
          },
        );
        assert.equal(denied.status, 403);
        const enabled = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/join-code`,
          {
            method: "PATCH",
            token: owner.token,
            body: { action: "ENABLE" },
          },
        );
        assert.equal(enabled.status, 200);
        assert.equal(enabled.payload.data.joinCodeEnabled, true);
        assert.ok(enabled.payload.data.joinCode);
        const stored = await Workspace.findById(workspaceA.id)
          .select("+joinCodeHash")
          .lean();
        assert.notEqual(stored.joinCodeHash, enabled.payload.data.joinCode);
        assert.equal(
          await WorkspaceMembership.countDocuments({
            workspaceId: workspaceA.id,
            userId: outsider.user._id,
          }),
          0,
        );
        phase4OldJoinCode = enabled.payload.data.joinCode;
      });

      await t.test("validating a code reveals only workspace join requirements", async () => {
        const requester = await createTestUser("Phase 4 Requester");
        const response = await request(baseUrl, "/workspace-join/validate-code", {
          method: "POST",
          token: requester.token,
          body: { joinCode: phase4OldJoinCode },
        });
        assert.equal(response.status, 200);
        assert.deepEqual(response.payload.data.workspace, {
          id: workspaceA.id,
          name: "Northstar Team",
          slug: "northstar-team",
          employeeIdRequired: false,
        });
        assert.equal(
          await WorkspaceMembership.countDocuments({
            workspaceId: workspaceA.id,
            userId: requester.user._id,
          }),
          0,
        );
        phase4Requester = requester;
      });

      await t.test("join-code request submission creates pending request only", async () => {
        const unauthenticated = await request(
          baseUrl,
          "/workspace-join/requests",
          {
            method: "POST",
            body: { joinCode: phase4OldJoinCode },
          },
        );
        assert.equal(unauthenticated.status, 401);

        const requester = phase4Requester;
        const submitted = await request(baseUrl, "/workspace-join/requests", {
          method: "POST",
          token: requester.token,
          body: {
            joinCode: phase4OldJoinCode,
            employeeId: " req-001 ",
            userId: owner.user._id,
            workspaceRole: "ADMIN",
          },
        });
        assert.equal(submitted.status, 201);
        assert.equal(submitted.payload.data.request.status, "PENDING");
        assert.equal(submitted.payload.data.request.employeeId, "REQ-001");
        const joinRequestNotifications = await Notification.find({
          type: "WORKSPACE_JOIN_REQUEST",
          relatedEntityId: submitted.payload.data.request.id,
        })
          .select("recipientId workspaceId")
          .lean();
        assert.deepEqual(
          new Set(
            joinRequestNotifications.map(({ recipientId }) =>
              recipientId.toString(),
            ),
          ),
          new Set([owner.user._id.toString(), adminA.user._id.toString()]),
        );
        assert.ok(
          joinRequestNotifications.every(
            ({ workspaceId }) => workspaceId.toString() === workspaceA.id,
          ),
        );
        assert.equal(
          await WorkspaceMembership.countDocuments({
            workspaceId: workspaceA.id,
            userId: requester.user._id,
          }),
          0,
        );
        const duplicate = await request(baseUrl, "/workspace-join/requests", {
          method: "POST",
          token: requester.token,
          body: { joinCode: phase4OldJoinCode },
        });
        assert.equal(duplicate.status, 409);

        const duplicateEmployeeUser = await createTestUser(
          "Phase 4 Duplicate Pending Employee",
        );
        const duplicateEmployee = await request(
          baseUrl,
          "/workspace-join/requests",
          {
            method: "POST",
            token: duplicateEmployeeUser.token,
            body: {
              joinCode: phase4OldJoinCode,
              employeeId: "REQ-001",
            },
          },
        );
        assert.equal(duplicateEmployee.status, 409);
        phase4JoinRequestId = submitted.payload.data.request.id;
      });

      await t.test("only workspace admins can list and approve join requests", async () => {
        const denied = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/join-requests`,
          { token: memberD.token },
        );
        assert.equal(denied.status, 403);
        const listed = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/join-requests?status=PENDING`,
          { token: owner.token },
        );
        assert.equal(listed.status, 200);
        assert.ok(
          listed.payload.data.requests.some(
            (item) => item.id === phase4JoinRequestId,
          ),
        );
        const approved = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/join-requests/${phase4JoinRequestId}`,
          {
            method: "PATCH",
            token: owner.token,
            body: { action: "APPROVE" },
          },
        );
        assert.equal(approved.status, 200);
        assert.equal(approved.payload.data.request.status, "APPROVED");
        const requesterMembership = await WorkspaceMembership.findOne({
          workspaceId: workspaceA.id,
          userId: phase4Requester.user._id,
        });
        assert.equal(requesterMembership.workspaceRole, "MEMBER");
        assert.equal(requesterMembership.membershipStatus, "ACTIVE");
        const existingMemberRequest = await request(
          baseUrl,
          "/workspace-join/requests",
          {
            method: "POST",
            token: phase4Requester.token,
            body: { joinCode: phase4OldJoinCode },
          },
        );
        assert.equal(existingMemberRequest.status, 409);
      });

      await t.test("rejection preserves history and allows later request", async () => {
        const rejectedUser = await createTestUser("Phase 4 Rejected User");
        const created = await request(baseUrl, "/workspace-join/requests", {
          method: "POST",
          token: rejectedUser.token,
          body: { joinCode: phase4OldJoinCode },
        });
        const requestId = created.payload.data.request.id;
        const rejected = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/join-requests/${requestId}`,
          {
            method: "PATCH",
            token: owner.token,
            body: { action: "REJECT", rejectionReason: "Not now" },
          },
        );
        assert.equal(rejected.status, 200);
        assert.equal(rejected.payload.data.request.status, "REJECTED");
        assert.equal(
          await WorkspaceMembership.exists({
            workspaceId: workspaceA.id,
            userId: rejectedUser.user._id,
          }),
          null,
        );
        const retry = await request(baseUrl, "/workspace-join/requests", {
          method: "POST",
          token: rejectedUser.token,
          body: { joinCode: phase4OldJoinCode },
        });
        assert.equal(retry.status, 201);
        assert.equal(
          await WorkspaceJoinRequest.countDocuments({
            workspaceId: workspaceA.id,
            userId: rejectedUser.user._id,
            status: "REJECTED",
          }),
          1,
        );
      });

      await t.test("admin cancellation preserves pending request history", async () => {
        const cancelUser = await createTestUser("Phase 4 Cancel User");
        const created = await request(baseUrl, "/workspace-join/requests", {
          method: "POST",
          token: cancelUser.token,
          body: { joinCode: phase4OldJoinCode },
        });
        const cancelled = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/join-requests/${created.payload.data.request.id}/cancel`,
          { method: "POST", token: owner.token },
        );
        assert.equal(cancelled.status, 200);
        assert.equal(cancelled.payload.data.request.status, "CANCELLED");
        assert.ok(
          await WorkspaceJoinRequest.exists({
            _id: created.payload.data.request.id,
            status: "CANCELLED",
          }),
        );
      });

      await t.test("regenerating or disabling join codes leaves pending requests", async () => {
        const pendingUser = await createTestUser("Phase 4 Pending User");
        const created = await request(baseUrl, "/workspace-join/requests", {
          method: "POST",
          token: pendingUser.token,
          body: { joinCode: phase4OldJoinCode },
        });
        const regenerated = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/join-code`,
          {
            method: "PATCH",
            token: owner.token,
            body: { action: "REGENERATE" },
          },
        );
        assert.equal(regenerated.status, 200);
        assert.notEqual(
          regenerated.payload.data.joinCode,
          phase4OldJoinCode,
        );
        assert.equal(
          (
            await request(baseUrl, "/workspace-join/validate-code", {
              method: "POST",
              token: pendingUser.token,
              body: { joinCode: phase4OldJoinCode },
            })
          ).status,
          404,
        );
        assert.ok(
          await WorkspaceJoinRequest.exists({
            _id: created.payload.data.request.id,
            status: "PENDING",
          }),
        );
        const disabled = await request(
          baseUrl,
          `/workspaces/${workspaceA.id}/join-code`,
          {
            method: "PATCH",
            token: owner.token,
            body: { action: "DISABLE" },
          },
        );
        assert.equal(disabled.payload.data.joinCodeEnabled, false);
        assert.equal(
          (
            await request(baseUrl, "/workspace-join/requests", {
              method: "POST",
              token: pendingUser.token,
              body: { joinCode: regenerated.payload.data.joinCode },
            })
          ).status,
          404,
        );
        assert.ok(
          await WorkspaceJoinRequest.exists({
            _id: created.payload.data.request.id,
            status: "PENDING",
          }),
        );
      });

      await t.test("employee ID requirement and uniqueness are rechecked on approval", async () => {
        const code = await request(
          baseUrl,
          `/workspaces/${workspaceB.id}/join-code`,
          {
            method: "PATCH",
            token: owner.token,
            body: { action: "ENABLE" },
          },
        );
        workspaceBJoinCode = code.payload.data.joinCode;
        const requiredUser = await createTestUser("Phase 4 Required ID User");
        const missingId = await request(baseUrl, "/workspace-join/requests", {
          method: "POST",
          token: requiredUser.token,
          body: { joinCode: workspaceBJoinCode },
        });

        await t.test("cross-workspace request IDs cannot be reviewed", async () => {
          const requester = await createTestUser("Phase 4 Cross Scope User");
          const created = await request(baseUrl, "/workspace-join/requests", {
            method: "POST",
            token: requester.token,
            body: {
              joinCode: workspaceBJoinCode,
              employeeId: "EMP-CROSS",
            },
          });
          const response = await request(
            baseUrl,
            `/workspaces/${workspaceA.id}/join-requests/${created.payload.data.request.id}`,
            {
              method: "PATCH",
              token: owner.token,
              body: { action: "APPROVE" },
            },
          );
          assert.equal(response.status, 404);
        });

        await t.test("self-approval is blocked even for an inconsistent legacy request", async () => {
          const requestRecord = await WorkspaceJoinRequest.create({
            workspaceId: workspaceA.id,
            userId: adminA.user._id,
            status: "PENDING",
          });
          const response = await request(
            baseUrl,
            `/workspaces/${workspaceA.id}/join-requests/${requestRecord._id}`,
            {
              method: "PATCH",
              token: adminA.token,
              body: { action: "APPROVE" },
            },
          );
          assert.equal(response.status, 403);
          assert.equal(
            (await WorkspaceJoinRequest.findById(requestRecord._id)).status,
            "PENDING",
          );

          const invitationUser = await createTestUser(
            "Phase 4 Required ID Invitee",
          );
          const invitation = await request(
            baseUrl,
            `/workspaces/${workspaceB.id}/invitations`,
            {
              method: "POST",
              token: owner.token,
              body: { invitedEmail: invitationUser.user.email },
            },
          );
          const missingEmployeeId = await request(
            baseUrl,
            `/invitations/workspace/${invitation.payload.data.invitationToken}/accept`,
            {
              method: "POST",
              token: invitationUser.token,
              body: {},
            },
          );
          assert.equal(missingEmployeeId.status, 400);
        });

        await t.test("concurrent approval attempts create only one membership", async () => {
          const concurrentUser = await createTestUser("Phase 4 Concurrent Approval");
          const created = await request(baseUrl, "/workspace-join/requests", {
            method: "POST",
            token: concurrentUser.token,
            body: {
              joinCode: workspaceBJoinCode,
              employeeId: "EMP-CONCURRENT",
            },
          });
          const path = `/workspaces/${workspaceB.id}/join-requests/${created.payload.data.request.id}`;
          const responses = await Promise.all([
            request(baseUrl, path, {
              method: "PATCH",
              token: owner.token,
              body: { action: "APPROVE" },
            }),
            request(baseUrl, path, {
              method: "PATCH",
              token: owner.token,
              body: { action: "APPROVE" },
            }),
          ]);
          assert.equal(responses.filter((response) => response.status === 200).length, 1);
          assert.equal(
            await WorkspaceMembership.countDocuments({
              workspaceId: workspaceB.id,
              userId: concurrentUser.user._id,
            }),
            1,
          );
        });

        await t.test("invitation acceptance is single-use under concurrent requests", async () => {
          const invitee = await createTestUser("Phase 4 Concurrent Invitee");
          const created = await request(
            baseUrl,
            `/workspaces/${workspaceA.id}/invitations`,
            {
              method: "POST",
              token: owner.token,
              body: { invitedEmail: invitee.user.email },
            },
          );
          const path = `/invitations/workspace/${created.payload.data.invitationToken}/accept`;
          const responses = await Promise.all([
            request(baseUrl, path, {
              method: "POST",
              token: invitee.token,
              body: {},
            }),
            request(baseUrl, path, {
              method: "POST",
              token: invitee.token,
              body: {},
            }),
          ]);
          assert.equal(responses.filter((response) => response.status === 200).length, 1);
          assert.equal(
            await WorkspaceMembership.countDocuments({
              workspaceId: workspaceA.id,
              userId: invitee.user._id,
            }),
            1,
          );
        });

        await t.test("join-code validation applies a request limit", async () => {
          const limitedUser = await createTestUser("Phase 4 Rate Limited");
          const responses = [];
          for (let attempt = 0; attempt < 11; attempt += 1) {
            responses.push(
              await request(baseUrl, "/workspace-join/validate-code", {
                method: "POST",
                token: limitedUser.token,
                body: { joinCode: "INVALID-CODE-0000" },
              }),
            );
          }
          assert.ok(responses.some((response) => response.status === 429));
        });
        assert.equal(missingId.status, 400);
        const ownerEmployeeId = await request(baseUrl, "/workspace-join/requests", {
          method: "POST",
          token: requiredUser.token,
          body: {
            joinCode: workspaceBJoinCode,
            employeeId: "EMP-OWNER",
          },
        });
        assert.equal(ownerEmployeeId.status, 409);
        const valid = await request(baseUrl, "/workspace-join/requests", {
          method: "POST",
          token: requiredUser.token,
          body: { joinCode: workspaceBJoinCode, employeeId: "EMP-REQ" },
        });
        assert.equal(valid.status, 201);
        const collisionOwner = await createTestUser("Phase 4 Collision Owner");
        await createOrRejoinWorkspaceMembership({
          workspaceId: workspaceB.id,
          userId: collisionOwner.user._id,
          employeeId: "EMP-REQ",
        });
        const duplicateApproval = await request(
          baseUrl,
          `/workspaces/${workspaceB.id}/join-requests/${valid.payload.data.request.id}`,
          {
            method: "PATCH",
            token: owner.token,
            body: { action: "APPROVE" },
          },
        );
        assert.equal(duplicateApproval.status, 409);
        assert.equal(
          (
            await WorkspaceJoinRequest.findById(
              valid.payload.data.request.id,
            )
          ).status,
          "PENDING",
        );
      });

      await t.test("Phase 5 project APIs enforce project and workspace boundaries", async (t) => {
        let project;
        let projectMember;
        let siblingProject;
        let siblingTask;
        let projectManagerUser;
        let projectManagerMembership;
        let invitee;
        let invitationToken;

        await t.test("workspace admins create a project with a manager membership", async () => {
          const created = await request(
            baseUrl,
            `/workspaces/${workspaceA.id}/projects`,
            {
              method: "POST",
              token: owner.token,
              body: {
                name: "Apollo Delivery",
                key: " ap ",
                description: "Private project",
                createdBy: outsider.user._id,
                workspaceId: workspaceB.id,
              },
            },
          );
          assert.equal(created.status, 201);
          project = created.payload.data.project;
          assert.equal(project.key, "AP");
          assert.equal(project.createdBy, owner.user._id.toString());
          assert.equal(created.payload.data.membership.roles[0], "PROJECT_MANAGER");

          const unauthorized = await request(
            baseUrl,
            `/workspaces/${workspaceA.id}/projects`,
            {
              method: "POST",
              token: memberC.token,
              body: { name: "Unauthorized", key: "NO" },
            },
          );
          assert.equal(unauthorized.status, 403);
          assert.equal(
            (await Project.findById(project.id)).workspaceId.toString(),
            workspaceA.id,
          );
        });

        await t.test("project key uniqueness is workspace-scoped", async () => {
          const duplicate = await request(
            baseUrl,
            `/workspaces/${workspaceA.id}/projects`,
            {
              method: "POST",
              token: owner.token,
              body: { name: "Duplicate key", key: "ap" },
            },
          );
          assert.equal(duplicate.status, 409);

          const otherWorkspace = await request(
            baseUrl,
            `/workspaces/${workspaceB.id}/projects`,
            {
              method: "POST",
              token: owner.token,
              body: { name: "Apollo elsewhere", key: "AP" },
            },
          );
          assert.equal(otherWorkspace.status, 201);
        });

        await t.test("workspace membership alone does not grant project access", async () => {
          const listing = await request(
            baseUrl,
            `/workspaces/${workspaceA.id}/projects`,
            { token: memberC.token },
          );
          assert.equal(listing.status, 200);
          assert.deepEqual(listing.payload.data.projects, []);
          const denied = await request(baseUrl, `/projects/${project.id}`, {
            token: memberC.token,
          });
          assert.equal(denied.status, 403);
          const adminDenied = await request(baseUrl, `/projects/${project.id}`, {
            token: adminA.token,
          });
          assert.equal(adminDenied.status, 403);
        });

        await t.test("workspace admins can manage membership without gaining project details", async () => {
          const target = await createTestUser("Phase 5 Member Target");
          await createOrRejoinWorkspaceMembership({
            workspaceId: workspaceA.id,
            userId: target.user._id,
          });
          const added = await request(
            baseUrl,
            `/projects/${project.id}/members`,
            {
              method: "POST",
              token: adminA.token,
              body: {
                userId: target.user._id.toString(),
                roles: ["DEVELOPER", "TESTER"],
                membershipStatus: "REMOVED",
              },
            },
          );
          assert.equal(added.status, 201);
          projectMember = added.payload.data.membership;
          assert.deepEqual(projectMember.roles, ["DEVELOPER", "TESTER"]);
          const listed = await request(
            baseUrl,
            `/projects/${project.id}/members`,
            { token: adminA.token },
          );
          assert.equal(listed.status, 200);
          const detailsDenied = await request(
            baseUrl,
            `/projects/${project.id}`,
            { token: adminA.token },
          );
          assert.equal(detailsDenied.status, 403);
          const duplicate = await request(
            baseUrl,
            `/projects/${project.id}/members`,
            {
              method: "POST",
              token: owner.token,
              body: {
                userId: target.user._id.toString(),
                roles: ["DEVELOPER"],
              },
            },
          );
          assert.equal(duplicate.status, 409);

          const selfAssignment = await request(
            baseUrl,
            `/projects/${project.id}/members`,
            {
              method: "POST",
              token: owner.token,
              body: {
                userId: owner.user._id.toString(),
                roles: ["PROJECT_MANAGER"],
              },
            },
          );
          assert.equal(selfAssignment.status, 403);
        });

        await t.test("project managers update roles without changing workspace roles", async () => {
          const updated = await request(
            baseUrl,
            `/projects/${project.id}/members/${projectMember.id}`,
            {
              method: "PATCH",
              token: owner.token,
              body: { addRoles: ["PRODUCT_OWNER"], removeRoles: ["TESTER"] },
            },
          );
          assert.equal(updated.status, 200);
          assert.deepEqual(updated.payload.data.membership.roles, [
            "DEVELOPER",
            "PRODUCT_OWNER",
          ]);
          const workspaceMembership = await WorkspaceMembership.findOne({
            workspaceId: workspaceA.id,
            userId: projectMember.user.id,
          });
          assert.equal(workspaceMembership.workspaceRole, "MEMBER");

          const forbidden = await request(
            baseUrl,
            `/projects/${project.id}/members/${projectMember.id}`,
            {
              method: "PATCH",
              token: memberC.token,
              body: { addRoles: ["PROJECT_MANAGER"] },
            },
          );
          assert.equal(forbidden.status, 403);

          const adminAdded = await request(
            baseUrl,
            `/projects/${project.id}/members`,
            {
              method: "POST",
              token: owner.token,
              body: {
                userId: adminA.user._id.toString(),
                roles: ["DEVELOPER"],
              },
            },
          );
          assert.equal(adminAdded.status, 201);
          const selfPromotion = await request(
            baseUrl,
            `/projects/${project.id}/members/${adminAdded.payload.data.membership.id}`,
            {
              method: "PATCH",
              token: adminA.token,
              body: { addRoles: ["PROJECT_MANAGER"] },
            },
          );
          assert.equal(selfPromotion.status, 403);
        });

        await t.test("cross-workspace users cannot be added to project", async () => {
          const outsideMember = await createTestUser("Phase 5 Other Workspace");
          await createOrRejoinWorkspaceMembership({
            workspaceId: workspaceB.id,
            userId: outsideMember.user._id,
          });
          const denied = await request(
            baseUrl,
            `/projects/${project.id}/members`,
            {
              method: "POST",
              token: owner.token,
              body: {
                userId: outsideMember.user._id.toString(),
                roles: ["DEVELOPER"],
              },
            },
          );
          assert.equal(denied.status, 409);
        });

        await t.test("project invitations hash tokens and require active workspace membership", async () => {
          projectManagerUser = await createTestUser("Phase 5 Project Manager");
          projectManagerMembership = await createOrRejoinWorkspaceMembership({
            workspaceId: workspaceA.id,
            userId: projectManagerUser.user._id,
          });
          const addedManager = await request(
            baseUrl,
            `/projects/${project.id}/members`,
            {
              method: "POST",
              token: owner.token,
              body: {
                userId: projectManagerUser.user._id.toString(),
                roles: ["PROJECT_MANAGER"],
              },
            },
          );
          assert.equal(addedManager.status, 201);

          const memberCannotInvite = await request(
            baseUrl,
            `/projects/${project.id}/invitations`,
            {
              method: "POST",
              token: memberC.token,
              body: {
                invitedEmail: "not-an-active-member@example.test",
                roles: ["DEVELOPER"],
              },
            },
          );
          assert.equal(memberCannotInvite.status, 403);

          invitee = await createTestUser("Phase 5 Project Invitee");
          await createOrRejoinWorkspaceMembership({
            workspaceId: workspaceA.id,
            userId: invitee.user._id,
          });
          const created = await request(
            baseUrl,
            `/projects/${project.id}/invitations`,
            {
              method: "POST",
              token: projectManagerUser.token,
              body: {
                invitedEmail: invitee.user.email,
                roles: ["DEVELOPER", "TESTER"],
              },
            },
          );
          assert.equal(created.status, 201);
          invitationToken = created.payload.data.invitationToken;
          const stored = await ProjectInvitation.findById(
            created.payload.data.invitation.id,
          )
            .select("+tokenHash")
            .lean();
          assert.notEqual(stored.tokenHash, invitationToken);
          assert.equal(
            Object.hasOwn(created.payload.data.invitation, "tokenHash"),
            false,
          );
          const duplicate = await request(
            baseUrl,
            `/projects/${project.id}/invitations`,
            {
              method: "POST",
              token: owner.token,
              body: {
                invitedEmail: invitee.user.email,
                roles: ["DEVELOPER"],
              },
            },
          );
          assert.equal(duplicate.status, 409);

          const adminInvitee = await createTestUser("Phase 5 Admin Invitee");
          const selfInvitation = await request(
            baseUrl,
            `/projects/${project.id}/invitations`,
            {
              method: "POST",
              token: adminA.token,
              body: {
                invitedEmail: adminA.user.email,
                roles: ["PROJECT_MANAGER"],
              },
            },
          );
          assert.equal(selfInvitation.status, 403);
          const adminInvitation = await request(
            baseUrl,
            `/projects/${project.id}/invitations`,
            {
              method: "POST",
              token: adminA.token,
              body: {
                invitedEmail: adminInvitee.user.email,
                roles: ["TESTER"],
              },
            },
          );
          assert.equal(adminInvitation.status, 201);
        });

        await t.test("project invitation acceptance matches email and assigns only invited roles", async () => {
          const preview = await request(
            baseUrl,
            `/project-invitations/${invitationToken}/preview`,
            { method: "POST", token: invitee.token },
          );
          assert.equal(preview.status, 200);
          assert.equal(preview.payload.data.emailMatches, true);
          assert.equal(preview.payload.data.hasWorkspaceMembership, true);
          assert.equal(
            await ProjectMembership.countDocuments({
              projectId: project.id,
              userId: invitee.user._id,
            }),
            0,
          );

          const wrongAccount = await request(
            baseUrl,
            `/project-invitations/${invitationToken}/accept`,
            {
              method: "POST",
              token: outsider.token,
              body: { roles: ["PROJECT_MANAGER"] },
            },
          );
          assert.equal(wrongAccount.status, 403);

          const notYetWorkspaceMember = await request(
            baseUrl,
            `/projects/${project.id}/invitations`,
            {
              method: "POST",
              token: projectManagerUser.token,
              body: {
                invitedEmail: outsider.user.email,
                roles: ["DEVELOPER"],
              },
            },
          );
          assert.equal(notYetWorkspaceMember.status, 201);
          const workspaceRequired = await request(
            baseUrl,
            `/project-invitations/${notYetWorkspaceMember.payload.data.invitationToken}/accept`,
            {
              method: "POST",
              token: outsider.token,
              body: {},
            },
          );
          assert.equal(workspaceRequired.status, 409);

          const accepted = await request(
            baseUrl,
            `/project-invitations/${invitationToken}/accept`,
            {
              method: "POST",
              token: invitee.token,
              body: { roles: ["PROJECT_MANAGER"] },
            },
          );
          assert.equal(accepted.status, 200);
          assert.deepEqual(
            accepted.payload.data.membership.roles,
            ["DEVELOPER", "TESTER"],
          );
        });

        await t.test("project invitations can be revoked or expire", async () => {
          const revokeTarget = await createTestUser("Phase 5 Revoked Invitee");
          const revokeTargetWorkspace = await createOrRejoinWorkspaceMembership({
            workspaceId: workspaceA.id,
            userId: revokeTarget.user._id,
          });
          assert.equal(revokeTargetWorkspace.membershipStatus, "ACTIVE");
          const created = await request(
            baseUrl,
            `/projects/${project.id}/invitations`,
            {
              method: "POST",
              token: owner.token,
              body: {
                invitedEmail: revokeTarget.user.email,
                roles: ["DEVELOPER"],
              },
            },
          );
          const invitationId = created.payload.data.invitation.id;
          const revoked = await request(
            baseUrl,
            `/projects/${project.id}/invitations/${invitationId}/revoke`,
            {
              method: "POST",
              token: owner.token,
            },
          );
          assert.equal(revoked.status, 200);
          const revokedAcceptance = await request(
            baseUrl,
            `/project-invitations/${created.payload.data.invitationToken}/accept`,
            { method: "POST", token: revokeTarget.token },
          );
          assert.equal(revokedAcceptance.status, 404);

          const expiredTarget = await createTestUser("Phase 5 Expired Invitee");
          await createOrRejoinWorkspaceMembership({
            workspaceId: workspaceA.id,
            userId: expiredTarget.user._id,
          });
          const expired = await request(
            baseUrl,
            `/projects/${project.id}/invitations`,
            {
              method: "POST",
              token: owner.token,
              body: {
                invitedEmail: expiredTarget.user.email,
                roles: ["DEVELOPER"],
              },
            },
          );
          await ProjectInvitation.updateOne(
            { _id: expired.payload.data.invitation.id },
            { $set: { expiresAt: new Date(0) } },
          );
          const expiredAcceptance = await request(
            baseUrl,
            `/project-invitations/${expired.payload.data.invitationToken}/accept`,
            { method: "POST", token: expiredTarget.token },
          );
          assert.equal(expiredAcceptance.status, 404);
        });

        await t.test("project removal preserves workspace membership and removed project history", async () => {
          const removed = await request(
            baseUrl,
            `/projects/${project.id}/members/${projectMember.id}`,
            {
              method: "DELETE",
              token: owner.token,
            },
          );
          assert.equal(removed.status, 200);
          assert.equal(
            (await ProjectMembership.findById(projectMember.id)).membershipStatus,
            "REMOVED",
          );
          assert.equal(
            (await WorkspaceMembership.findOne({
              workspaceId: workspaceA.id,
              userId: projectMember.user.id,
            })).membershipStatus,
            "ACTIVE",
          );
          const readded = await request(
            baseUrl,
            `/projects/${project.id}/members`,
            {
              method: "POST",
              token: owner.token,
              body: {
                userId: projectMember.user.id,
                roles: ["DEVELOPER"],
              },
            },
          );
          assert.equal(readded.status, 201);
          assert.equal(readded.payload.data.membership.id, projectMember.id);
        });

        await t.test("project manager can update project and suspended workspace users lose access", async () => {
          const updated = await request(
            baseUrl,
            `/projects/${project.id}`,
            {
              method: "PATCH",
              token: owner.token,
              body: { name: "Apollo Release", description: "Updated" },
            },
          );
          assert.equal(updated.status, 200);
          assert.equal(updated.payload.data.project.name, "Apollo Release");

          const suspendedUser = await createTestUser("Phase 5 Suspended Project User");
          const suspendedWorkspaceMembership =
            await createOrRejoinWorkspaceMembership({
              workspaceId: workspaceA.id,
              userId: suspendedUser.user._id,
            });
          const added = await request(
            baseUrl,
            `/projects/${project.id}/members`,
            {
              method: "POST",
              token: owner.token,
              body: {
                userId: suspendedUser.user._id.toString(),
                roles: ["DEVELOPER"],
              },
            },
          );
          assert.equal(added.status, 201);
          const suspended = await request(
            baseUrl,
            `/workspaces/${workspaceA.id}/members/${suspendedWorkspaceMembership._id}`,
            {
              method: "PATCH",
              token: owner.token,
              body: { membershipStatus: "SUSPENDED" },
            },
          );
          assert.equal(suspended.status, 200);
          const denied = await request(baseUrl, `/projects/${project.id}`, {
            token: suspendedUser.token,
          });
          assert.equal(denied.status, 404);
          const crossWorkspace = await request(
            baseUrl,
            `/projects/${project.id}`,
            { token: outsider.token },
          );
          assert.equal(crossWorkspace.status, 404);
        });

        await t.test("Phase 6 task APIs enforce backlog, membership and ordering rules", async (t) => {
          let productOwner;
          let firstTask;

          await t.test("Product Owners create validated tasks with server-owned identity and atomic keys", async () => {
            productOwner = await createTestUser("Phase 6 Product Owner");
            await createOrRejoinWorkspaceMembership({
              workspaceId: workspaceA.id,
              userId: productOwner.user._id,
            });
            const addedOwner = await request(
              baseUrl,
              `/projects/${project.id}/members`,
              {
                method: "POST",
                token: owner.token,
                body: {
                  userId: productOwner.user._id.toString(),
                  roles: ["PRODUCT_OWNER"],
                },
              },
            );
            assert.equal(addedOwner.status, 201);

            const unauthorized = await request(
              baseUrl,
              `/projects/${project.id}/tasks`,
              {
                method: "POST",
                token: adminA.token,
                body: { title: "Not allowed" },
              },
            );
            assert.equal(unauthorized.status, 403);

            const created = await request(
              baseUrl,
              `/projects/${project.id}/tasks`,
              {
                method: "POST",
                token: productOwner.token,
                body: {
                  title: "Prepare payment flow",
                  type: "BUG",
                  priority: "HIGH",
                  status: "TODO",
                  storyPoints: 5,
                  dueDate: "2027-01-15",
                  acceptanceCriteria: "The payment can be retried safely.",
                  projectId: workspaceB.id,
                  reporterId: owner.user._id,
                  taskKey: "FORGED-44",
                  backlogOrder: -1,
                  sprintId: null,
                },
              },
            );
            assert.equal(created.status, 201);
            firstTask = created.payload.data.task;
            assert.equal(firstTask.projectId, project.id);
            assert.equal(firstTask.reporterId, productOwner.user._id.toString());
            assert.match(firstTask.taskKey, /^AP-\d+$/);
            assert.equal(firstTask.backlogOrder, 1024);
            assert.equal(firstTask.sprintId, null);

            const invalid = await request(
              baseUrl,
              `/projects/${project.id}/tasks`,
              {
                method: "POST",
                token: productOwner.token,
                body: { title: "Invalid task", storyPoints: 4 },
              },
            );
            assert.equal(invalid.status, 400);
          });

          await t.test("concurrent task creation allocates unique task keys", async () => {
            const responses = await Promise.all(
              Array.from({ length: 3 }, (_, index) =>
                request(baseUrl, `/projects/${project.id}/tasks`, {
                  method: "POST",
                  token: productOwner.token,
                  body: { title: `Concurrent task ${index + 1}` },
                }),
              ),
            );
            assert.deepEqual(responses.map((response) => response.status), [
              201,
              201,
              201,
            ]);
            const keys = responses.map(
              (response) => response.payload.data.task.taskKey,
            );
            assert.equal(new Set(keys).size, 3);
            assert.ok(keys.every((key) => /^AP-\d+$/.test(key)));
          });

          await t.test("backlog listing filters and paginates only this project's unsprinted tasks", async () => {
            const filtered = await request(
              baseUrl,
              `/projects/${project.id}/tasks?status=todo&priority=high&type=bug&assigneeId=unassigned&q=payment&page=1&limit=1`,
              { token: owner.token },
            );
            assert.equal(filtered.status, 200);
            assert.equal(filtered.payload.data.tasks.length, 1);
            assert.equal(filtered.payload.data.tasks[0].id, firstTask.id);
            assert.equal(filtered.payload.data.pagination.total, 1);

            const paged = await request(
              baseUrl,
              `/projects/${project.id}/tasks?page=1&limit=2`,
              { token: owner.token },
            );
            assert.equal(paged.status, 200);
            assert.equal(paged.payload.data.tasks.length, 2);
            assert.equal(paged.payload.data.pagination.total, 4);
            assert.ok(
              paged.payload.data.tasks.every(
                (task) => task.projectId === project.id && task.sprintId === null,
              ),
            );
          });

          await t.test("task detail edits and status changes use their distinct capabilities", async () => {
            const forbiddenEdit = await request(
              baseUrl,
              `/tasks/${firstTask.id}`,
              {
                method: "PATCH",
                token: adminA.token,
                body: { title: "Developer cannot edit details" },
              },
            );
            assert.equal(forbiddenEdit.status, 403);

            const updated = await request(baseUrl, `/tasks/${firstTask.id}`, {
              method: "PATCH",
              token: owner.token,
              body: { title: "Prepare safe payment flow" },
            });
            assert.equal(updated.status, 200);
            assert.equal(updated.payload.data.task.title, "Prepare safe payment flow");

            const invalidStatus = await request(
              baseUrl,
              `/tasks/${firstTask.id}/status`,
              {
                method: "PATCH",
                token: adminA.token,
                body: { status: "BLOCKED" },
              },
            );
            assert.equal(invalidStatus.status, 400);
            const statusUpdated = await request(
              baseUrl,
              `/tasks/${firstTask.id}/status`,
              {
                method: "PATCH",
                token: adminA.token,
                body: { status: "IN_PROGRESS" },
              },
            );
            assert.equal(statusUpdated.status, 200);
            assert.equal(statusUpdated.payload.data.task.status, "IN_PROGRESS");
          });

          await t.test("assignment requires an active member of the same project and workspace", async () => {
            const unauthorizedAssignment = await request(
              baseUrl,
              `/tasks/${firstTask.id}/assignee`,
              {
                method: "PATCH",
                token: adminA.token,
                body: { assigneeId: owner.user._id.toString() },
              },
            );
            assert.equal(unauthorizedAssignment.status, 403);

            const assigned = await request(
              baseUrl,
              `/tasks/${firstTask.id}/assignee`,
              {
                method: "PATCH",
                token: owner.token,
                body: { assigneeId: adminA.user._id.toString() },
              },
            );
            assert.equal(assigned.status, 200);
            assert.equal(
              assigned.payload.data.task.assigneeId,
              adminA.user._id.toString(),
            );
            const unassigned = await request(
              baseUrl,
              `/tasks/${firstTask.id}/assignee`,
              {
                method: "PATCH",
                token: owner.token,
                body: { assigneeId: null },
              },
            );
            assert.equal(unassigned.status, 200);
            assert.equal(unassigned.payload.data.task.assigneeId, null);

            const outsideWorkspace = await request(
              baseUrl,
              `/tasks/${firstTask.id}/assignee`,
              {
                method: "PATCH",
                token: owner.token,
                body: { assigneeId: outsider.user._id.toString() },
              },
            );
            assert.equal(outsideWorkspace.status, 409);

            const nonmemberUser = await createTestUser("Phase 6 Nonproject Assignee");
            await createOrRejoinWorkspaceMembership({
              workspaceId: workspaceA.id,
              userId: nonmemberUser.user._id,
            });
            const nonmemberAssignee = await request(
              baseUrl,
              `/tasks/${firstTask.id}/assignee`,
              {
                method: "PATCH",
                token: owner.token,
                body: { assigneeId: nonmemberUser.user._id.toString() },
              },
            );
            assert.equal(nonmemberAssignee.status, 409);
            const nonmemberStatus = await request(
              baseUrl,
              `/tasks/${firstTask.id}/status`,
              {
                method: "PATCH",
                token: nonmemberUser.token,
                body: { status: "DONE" },
              },
            );
            assert.equal(nonmemberStatus.status, 403);

            const inactiveUser = await createTestUser("Phase 6 Suspended Assignee");
            const inactiveWorkspaceMembership =
              await createOrRejoinWorkspaceMembership({
                workspaceId: workspaceA.id,
                userId: inactiveUser.user._id,
              });
            const added = await request(
              baseUrl,
              `/projects/${project.id}/members`,
              {
                method: "POST",
                token: owner.token,
                body: {
                  userId: inactiveUser.user._id.toString(),
                  roles: ["DEVELOPER"],
                },
              },
            );
            assert.equal(added.status, 201);
            const suspended = await request(
              baseUrl,
              `/workspaces/${workspaceA.id}/members/${inactiveWorkspaceMembership._id}`,
              {
                method: "PATCH",
                token: owner.token,
                body: { membershipStatus: "SUSPENDED" },
              },
            );
            assert.equal(suspended.status, 200);
            const inactiveAssignee = await request(
              baseUrl,
              `/tasks/${firstTask.id}/assignee`,
              {
                method: "PATCH",
                token: owner.token,
                body: { assigneeId: inactiveUser.user._id.toString() },
              },
            );
            assert.equal(inactiveAssignee.status, 409);
          });

          await t.test("reordering is atomic and rejects foreign-project tasks", async () => {
            const createdSibling = await request(
              baseUrl,
              `/workspaces/${workspaceA.id}/projects`,
              {
                method: "POST",
                token: owner.token,
                body: { name: "Sibling project", key: "SIB" },
              },
            );
            assert.equal(createdSibling.status, 201);
            siblingProject = createdSibling.payload.data.project;
            const addedMember = await request(
              baseUrl,
              `/projects/${siblingProject.id}/members`,
              {
                method: "POST",
                token: owner.token,
                body: {
                  userId: adminB.user._id.toString(),
                  roles: ["DEVELOPER"],
                },
              },
            );
            assert.equal(addedMember.status, 201);
            const createdForeignTask = await request(
              baseUrl,
              `/projects/${siblingProject.id}/tasks`,
              {
                method: "POST",
                token: owner.token,
                body: { title: "Foreign task" },
              },
            );
            assert.equal(createdForeignTask.status, 201);
            siblingTask = createdForeignTask.payload.data.task;

            const beforeReorder = await request(
              baseUrl,
              `/projects/${project.id}/tasks?limit=100`,
              { token: owner.token },
            );
            const ordered = beforeReorder.payload.data.tasks;
            const move = await request(
              baseUrl,
              `/projects/${project.id}/backlog/reorder`,
              {
                method: "PATCH",
                token: productOwner.token,
                body: {
                  taskIds: [ordered[ordered.length - 1].id],
                  beforeTaskId: ordered[0].id,
                },
              },
            );
            assert.equal(move.status, 200);
            const afterReorder = await request(
              baseUrl,
              `/projects/${project.id}/tasks?limit=100`,
              { token: owner.token },
            );
            assert.equal(
              afterReorder.payload.data.tasks[0].id,
              ordered[ordered.length - 1].id,
            );

            const foreignReorder = await request(
              baseUrl,
              `/projects/${project.id}/backlog/reorder`,
              {
                method: "PATCH",
                token: owner.token,
                body: { taskIds: [siblingTask.id] },
              },
            );
            assert.equal(foreignReorder.status, 400);
            const afterRejectedReorder = await request(
              baseUrl,
              `/projects/${project.id}/tasks?limit=100`,
              { token: owner.token },
            );
            assert.deepEqual(
              afterRejectedReorder.payload.data.tasks.map((task) => task.id),
              afterReorder.payload.data.tasks.map((task) => task.id),
            );

            const concurrentReorderTasks =
              afterRejectedReorder.payload.data.tasks;
            const concurrentMoves = await Promise.all([
              request(
                baseUrl,
                `/projects/${project.id}/backlog/reorder`,
                {
                  method: "PATCH",
                  token: owner.token,
                  body: {
                    taskIds: [concurrentReorderTasks[1].id],
                    beforeTaskId: concurrentReorderTasks[0].id,
                  },
                },
              ),
              request(
                baseUrl,
                `/projects/${project.id}/backlog/reorder`,
                {
                  method: "PATCH",
                  token: productOwner.token,
                  body: {
                    taskIds: [concurrentReorderTasks[2].id],
                    beforeTaskId: concurrentReorderTasks[1].id,
                  },
                },
              ),
            ]);
            assert.deepEqual(concurrentMoves.map((response) => response.status), [
              200,
              200,
            ]);
            const afterConcurrentMoves = await request(
              baseUrl,
              `/projects/${project.id}/tasks?limit=100`,
              { token: owner.token },
            );
            const finalTasks = afterConcurrentMoves.payload.data.tasks;
            assert.equal(new Set(finalTasks.map((task) => task.id)).size, 4);
            assert.equal(
              new Set(finalTasks.map((task) => task.backlogOrder)).size,
              4,
            );

            const crossProjectRead = await request(
              baseUrl,
              `/tasks/${firstTask.id}`,
              { token: adminB.token },
            );
            assert.equal(crossProjectRead.status, 403);
            const crossProjectUpdate = await request(
              baseUrl,
              `/tasks/${firstTask.id}`,
              {
                method: "PATCH",
                token: adminB.token,
                body: { title: "Cross-project update" },
              },
            );
            assert.equal(crossProjectUpdate.status, 403);
          });
        });

        await t.test("Phase 7 sprint APIs enforce lifecycle, scope and concurrency rules", async (t) => {
          let productOwner;
          let plannedSprint;
          let secondPlannedSprint;
          let completedTask;
          let incompleteTask;
          let cancellationTask;

          await t.test("Product Owners create planned sprints using validated server-owned data", async () => {
            productOwner = await createTestUser("Phase 7 Product Owner");
            await createOrRejoinWorkspaceMembership({
              workspaceId: workspaceA.id,
              userId: productOwner.user._id,
            });
            const addedOwner = await request(
              baseUrl,
              `/projects/${project.id}/members`,
              {
                method: "POST",
                token: owner.token,
                body: {
                  userId: productOwner.user._id.toString(),
                  roles: ["PRODUCT_OWNER"],
                },
              },
            );
            assert.equal(addedOwner.status, 201);

            const unauthorized = await request(
              baseUrl,
              `/projects/${project.id}/sprints`,
              {
                method: "POST",
                token: adminA.token,
                body: {
                  name: "Unauthorized sprint",
                  startDate: "2027-01-01",
                  endDate: "2027-01-14",
                },
              },
            );
            assert.equal(unauthorized.status, 403);

            const createSprintRequest = (name) =>
              request(baseUrl, `/projects/${project.id}/sprints`, {
                method: "POST",
                token: productOwner.token,
                body: {
                  name,
                  goal: "Deliver a tested increment",
                  startDate: "2027-01-01",
                  endDate: "2027-01-14",
                  status: "ACTIVE",
                  projectId: siblingProject.id,
                  createdBy: outsider.user._id.toString(),
                },
              });
            const created = await createSprintRequest("Phase 7 Sprint A");
            assert.equal(created.status, 201);
            plannedSprint = created.payload.data.sprint;
            assert.equal(plannedSprint.status, "PLANNED");
            assert.equal(plannedSprint.projectId, project.id);
            assert.equal(plannedSprint.createdBy, productOwner.user._id.toString());

            const second = await createSprintRequest("Phase 7 Sprint B");
            assert.equal(second.status, 201);
            secondPlannedSprint = second.payload.data.sprint;

            const invalidDates = await request(
              baseUrl,
              `/projects/${project.id}/sprints`,
              {
                method: "POST",
                token: productOwner.token,
                body: {
                  name: "Invalid sprint dates",
                  startDate: "2027-02-14",
                  endDate: "2027-02-14",
                },
              },
            );
            assert.equal(invalidDates.status, 400);

            const listed = await request(
              baseUrl,
              `/projects/${project.id}/sprints?status=planned&page=1&limit=1`,
              { token: owner.token },
            );
            assert.equal(listed.status, 200);
            assert.equal(listed.payload.data.sprints.length, 1);
            assert.equal(listed.payload.data.pagination.total, 2);

            const updated = await request(
              baseUrl,
              `/sprints/${plannedSprint.id}`,
              {
                method: "PATCH",
                token: productOwner.token,
                body: { goal: "A revised product goal" },
              },
            );
            assert.equal(updated.status, 200);
            assert.equal(updated.payload.data.sprint.goal, "A revised product goal");
            const unauthorizedUpdate = await request(
              baseUrl,
              `/sprints/${plannedSprint.id}`,
              {
                method: "PATCH",
                token: adminA.token,
                body: { name: "Unauthorized edit" },
              },
            );
            assert.equal(unauthorizedUpdate.status, 403);
            const productOwnerStart = await request(
              baseUrl,
              `/sprints/${plannedSprint.id}/start`,
              { method: "POST", token: productOwner.token },
            );
            assert.equal(productOwnerStart.status, 403);
          });

          await t.test("Planned scope changes are atomic and project-scoped", async () => {
            const createTaskRequest = (title, storyPoints) =>
              request(baseUrl, `/projects/${project.id}/tasks`, {
                method: "POST",
                token: productOwner.token,
                body: { title, storyPoints },
              });
            const [doneCreated, incompleteCreated, cancellationCreated] =
              await Promise.all([
                createTaskRequest("Phase 7 completed work", 3),
                createTaskRequest("Phase 7 incomplete work", 5),
                createTaskRequest("Phase 7 cancelled sprint work", 2),
              ]);
            assert.deepEqual(
              [doneCreated.status, incompleteCreated.status, cancellationCreated.status],
              [201, 201, 201],
            );
            completedTask = doneCreated.payload.data.task;
            incompleteTask = incompleteCreated.payload.data.task;
            cancellationTask = cancellationCreated.payload.data.task;

            const addTasks = (sprintId, token, taskIds) =>
              request(baseUrl, `/sprints/${sprintId}/tasks`, {
                method: "POST",
                token,
                body: { taskIds },
              });
            const assigned = await addTasks(
              plannedSprint.id,
              productOwner.token,
              [completedTask.id, incompleteTask.id],
            );
            assert.equal(assigned.status, 200);
            assert.equal(assigned.payload.data.count, 2);

            const duplicateAssignment = await addTasks(
              secondPlannedSprint.id,
              productOwner.token,
              [completedTask.id],
            );
            assert.equal(duplicateAssignment.status, 409);
            const duplicateIds = await addTasks(
              plannedSprint.id,
              productOwner.token,
              [cancellationTask.id, cancellationTask.id],
            );
            assert.equal(duplicateIds.status, 400);

            const foreignTask = await addTasks(
              plannedSprint.id,
              productOwner.token,
              [siblingTask.id],
            );
            assert.equal(foreignTask.status, 409);
            const unauthorizedScope = await addTasks(
              plannedSprint.id,
              adminA.token,
              [cancellationTask.id],
            );
            assert.equal(unauthorizedScope.status, 403);

            const moved = await request(
              baseUrl,
              `/sprints/${secondPlannedSprint.id}/tasks/move`,
              {
                method: "POST",
                token: productOwner.token,
                body: {
                  sourceSprintId: plannedSprint.id,
                  taskIds: [incompleteTask.id],
                },
              },
            );
            assert.equal(moved.status, 200);
            const removed = await request(
              baseUrl,
              `/sprints/${secondPlannedSprint.id}/tasks/${incompleteTask.id}`,
              { method: "DELETE", token: productOwner.token },
            );
            assert.equal(removed.status, 200);
            const returnedTask = await Task.findById(incompleteTask.id);
            assert.equal(returnedTask.sprintId, null);
            assert.ok(returnedTask.backlogOrder > completedTask.backlogOrder);
            const addedBack = await addTasks(
              plannedSprint.id,
              productOwner.token,
              [incompleteTask.id],
            );
            assert.equal(addedBack.status, 200);
            const cancellationAssignment = await addTasks(
              secondPlannedSprint.id,
              productOwner.token,
              [cancellationTask.id],
            );
            assert.equal(cancellationAssignment.status, 200);

            const statusUpdated = await request(
              baseUrl,
              `/tasks/${completedTask.id}/status`,
              {
                method: "PATCH",
                token: owner.token,
                body: { status: "DONE" },
              },
            );
            assert.equal(statusUpdated.status, 200);
            const details = await request(
              baseUrl,
              `/sprints/${plannedSprint.id}`,
              { token: owner.token },
            );
            assert.equal(details.status, 200);
            assert.deepEqual(details.payload.data.progress, {
              totalTasks: 2,
              completedTasks: 1,
              incompleteTasks: 1,
              totalStoryPoints: 8,
              completedStoryPoints: 3,
              remainingStoryPoints: 5,
            });
          });

          await t.test("Lifecycle transitions preserve sprint scope and terminal states", async () => {
            const started = await request(
              baseUrl,
              `/sprints/${plannedSprint.id}/start`,
              { method: "POST", token: owner.token },
            );
            assert.equal(started.status, 200);
            assert.equal(started.payload.data.sprint.status, "ACTIVE");
            assert.ok(started.payload.data.sprint.startedAt);

            const dateEditAfterStart = await request(
              baseUrl,
              `/sprints/${plannedSprint.id}`,
              {
                method: "PATCH",
                token: owner.token,
                body: { endDate: "2027-01-20" },
              },
            );
            assert.equal(dateEditAfterStart.status, 409);
            const secondActive = await request(
              baseUrl,
              `/sprints/${secondPlannedSprint.id}/start`,
              { method: "POST", token: owner.token },
            );
            assert.equal(secondActive.status, 409);
            const activeScopeChange = await request(
              baseUrl,
              `/sprints/${plannedSprint.id}/tasks`,
              {
                method: "POST",
                token: productOwner.token,
                body: { taskIds: [cancellationTask.id] },
              },
            );
            assert.equal(activeScopeChange.status, 409);
            const crossProjectRead = await request(
              baseUrl,
              `/sprints/${plannedSprint.id}`,
              { token: adminB.token },
            );
            assert.equal(crossProjectRead.status, 403);

            const completed = await request(
              baseUrl,
              `/sprints/${plannedSprint.id}/complete`,
              { method: "POST", token: owner.token },
            );
            assert.equal(completed.status, 200);
            assert.equal(completed.payload.data.sprint.status, "COMPLETED");
            assert.ok(completed.payload.data.sprint.completedAt);
            assert.deepEqual(completed.payload.data.progress, {
              totalTasks: 2,
              completedTasks: 1,
              incompleteTasks: 1,
              totalStoryPoints: 8,
              completedStoryPoints: 3,
              remainingStoryPoints: 5,
            });
            const keptIncompleteTask = await Task.findById(incompleteTask.id);
            assert.equal(keptIncompleteTask.sprintId.toString(), plannedSprint.id);
            assert.equal(keptIncompleteTask.status, "TODO");

            const terminalUpdate = await request(
              baseUrl,
              `/sprints/${plannedSprint.id}`,
              {
                method: "PATCH",
                token: owner.token,
                body: { goal: "Cannot change completed sprint" },
              },
            );
            assert.equal(terminalUpdate.status, 409);
            const terminalRestart = await request(
              baseUrl,
              `/sprints/${plannedSprint.id}/start`,
              { method: "POST", token: owner.token },
            );
            assert.equal(terminalRestart.status, 409);

            const cancelled = await request(
              baseUrl,
              `/sprints/${secondPlannedSprint.id}/cancel`,
              { method: "POST", token: owner.token },
            );
            assert.equal(cancelled.status, 200);
            assert.equal(cancelled.payload.data.sprint.status, "CANCELLED");
            assert.equal(cancelled.payload.data.returnedToBacklog.count, 1);
            const returnedOnCancel = await Task.findById(cancellationTask.id);
            assert.equal(returnedOnCancel.sprintId, null);
            const terminalCancel = await request(
              baseUrl,
              `/sprints/${secondPlannedSprint.id}/cancel`,
              { method: "POST", token: owner.token },
            );
            assert.equal(terminalCancel.status, 409);
          });

          await t.test("Concurrent assignment and starts are protected by database constraints", async () => {
            const createPlanned = async (name) => {
              const response = await request(
                baseUrl,
                `/projects/${project.id}/sprints`,
                {
                  method: "POST",
                  token: productOwner.token,
                  body: {
                    name,
                    startDate: "2027-02-01",
                    endDate: "2027-02-14",
                  },
                },
              );
              assert.equal(response.status, 201);
              return response.payload.data.sprint;
            };
            const [sprintC, sprintD] = await Promise.all([
              createPlanned("Phase 7 Sprint C"),
              createPlanned("Phase 7 Sprint D"),
            ]);
            const raceTaskResponse = await request(
              baseUrl,
              `/projects/${project.id}/tasks`,
              {
                method: "POST",
                token: productOwner.token,
                body: { title: "Phase 7 concurrent assignment task", storyPoints: 1 },
              },
            );
            assert.equal(raceTaskResponse.status, 201);
            const raceTask = raceTaskResponse.payload.data.task;
            const assignmentAttempts = await Promise.all([
              request(baseUrl, `/sprints/${sprintC.id}/tasks`, {
                method: "POST",
                token: productOwner.token,
                body: { taskIds: [raceTask.id] },
              }),
              request(baseUrl, `/sprints/${sprintD.id}/tasks`, {
                method: "POST",
                token: productOwner.token,
                body: { taskIds: [raceTask.id] },
              }),
            ]);
            assert.deepEqual(
              assignmentAttempts.map((response) => response.status).sort(),
              [200, 409],
            );
            const assignedRaceTask = await Task.findById(raceTask.id);
            assert.ok(
              [sprintC.id, sprintD.id].includes(
                assignedRaceTask.sprintId.toString(),
              ),
            );

            const startAttempts = await Promise.all([
              request(baseUrl, `/sprints/${sprintC.id}/start`, {
                method: "POST",
                token: owner.token,
              }),
              request(baseUrl, `/sprints/${sprintD.id}/start`, {
                method: "POST",
                token: owner.token,
              }),
            ]);
            assert.deepEqual(
              startAttempts.map((response) => response.status).sort(),
              [200, 409],
            );
            assert.equal(
              await Sprint.countDocuments({
                projectId: project.id,
                status: "ACTIVE",
              }),
              1,
            );
            await assert.rejects(
              Sprint.create({
                projectId: project.id,
                name: "Duplicate active sprint",
                startDate: new Date("2027-03-01T00:00:00.000Z"),
                endDate: new Date("2027-03-14T00:00:00.000Z"),
                status: "ACTIVE",
                createdBy: owner.user._id,
              }),
              (error) => error.code === 11000,
            );

            const siblingSprintResponse = await request(
              baseUrl,
              `/projects/${siblingProject.id}/sprints`,
              {
                method: "POST",
                token: owner.token,
                body: {
                  name: "Active in a different project",
                  startDate: "2027-02-01",
                  endDate: "2027-02-14",
                },
              },
            );
            assert.equal(siblingSprintResponse.status, 201);
            const siblingSprint = siblingSprintResponse.payload.data.sprint;
            const siblingStart = await request(
              baseUrl,
              `/sprints/${siblingSprint.id}/start`,
              { method: "POST", token: owner.token },
            );
            assert.equal(siblingStart.status, 200);

            const activeResponse = startAttempts.find(
              (response) => response.status === 200,
            );
            const plannedResponse = startAttempts.find(
              (response) => response.status === 409,
            );
            const activeSprintId = activeResponse.payload.data.sprint.id;
            const plannedSprintId =
              activeSprintId === sprintC.id ? sprintD.id : sprintC.id;
            const cancelled = await request(
              baseUrl,
              `/sprints/${plannedSprintId}/cancel`,
              { method: "POST", token: owner.token },
            );
            assert.equal(cancelled.status, 200);
            const completed = await request(
              baseUrl,
              `/sprints/${activeSprintId}/complete`,
              { method: "POST", token: owner.token },
            );
            assert.equal(completed.status, 200);
            assert.equal(plannedResponse.status, 409);
          });
        });

        await t.test("Phase 8 meeting and standup APIs enforce lifecycle, scope and membership rules", async (t) => {
          let scrumMaster;
          let member;
          let otherMember;
          let inactiveMember;
          let meeting;
          let siblingMeeting;

          const addProjectMember = async (name, roles) => {
            const user = await createTestUser(name);
            await createOrRejoinWorkspaceMembership({
              workspaceId: workspaceA.id,
              userId: user.user._id,
            });
            const added = await request(
              baseUrl,
              `/projects/${project.id}/members`,
              {
                method: "POST",
                token: owner.token,
                body: {
                  userId: user.user._id.toString(),
                  roles,
                },
              },
            );
            assert.equal(added.status, 201);
            return user;
          };

          await t.test("authorized facilitators manage meetings and members submit one update", async () => {
            scrumMaster = await addProjectMember(
              "Phase 8 Scrum Master",
              ["SCRUM_MASTER"],
            );
            member = await addProjectMember("Phase 8 Standup Member", [
              "DEVELOPER",
            ]);
            otherMember = await addProjectMember(
              "Phase 8 Other Standup Member",
              ["DEVELOPER"],
            );

            const deniedCreate = await request(
              baseUrl,
              `/projects/${project.id}/meetings`,
              {
                method: "POST",
                token: member.token,
                body: {
                  title: "Unauthorized meeting",
                  scheduledAt: "2027-03-10T09:00:00.000Z",
                },
              },
            );
            assert.equal(deniedCreate.status, 403);
            const workspaceAdminCreate = await request(
              baseUrl,
              `/projects/${project.id}/meetings`,
              {
                method: "POST",
                token: adminA.token,
                body: {
                  title: "Workspace admin has no project access",
                  scheduledAt: "2027-03-10T09:00:00.000Z",
                },
              },
            );
            assert.equal(workspaceAdminCreate.status, 403);

            const created = await request(
              baseUrl,
              `/projects/${project.id}/meetings`,
              {
                method: "POST",
                token: scrumMaster.token,
                body: {
                  title: "Phase 8 Daily Standup",
                  description: "Team sync",
                  scheduledAt: "2027-03-10T09:00:00.000Z",
                  status: "COMPLETED",
                  projectId: siblingProject.id,
                  createdBy: outsider.user._id.toString(),
                },
              },
            );
            assert.equal(created.status, 201);
            meeting = created.payload.data.meeting;
            assert.equal(meeting.projectId, project.id);
            assert.equal(meeting.createdBy, scrumMaster.user._id.toString());
            assert.equal(meeting.status, "SCHEDULED");

            const listed = await request(
              baseUrl,
              `/projects/${project.id}/meetings?page=1&limit=10&status=SCHEDULED`,
              { token: member.token },
            );
            assert.equal(listed.status, 200);
            assert.equal(listed.payload.data.meetings[0].id, meeting.id);
            assert.equal(
              listed.payload.data.meetings[0].myUpdateStatus,
              "NOT_SUBMITTED",
            );
            const details = await request(
              baseUrl,
              `/meetings/${meeting.id}`,
              { token: member.token },
            );
            assert.equal(details.status, 200);
            assert.equal(details.payload.data.meeting.myUpdateStatus, "NOT_SUBMITTED");
            const workspaceAdminRead = await request(
              baseUrl,
              `/meetings/${meeting.id}`,
              { token: adminA.token },
            );
            assert.equal(workspaceAdminRead.status, 403);
            const edited = await request(
              baseUrl,
              `/meetings/${meeting.id}`,
              {
                method: "PATCH",
                token: scrumMaster.token,
                body: {
                  title: "Phase 8 Daily Standup - Updated",
                  scheduledAt: "2027-03-10T09:30:00.000Z",
                },
              },
            );
            assert.equal(edited.status, 200);
            assert.equal(
              edited.payload.data.meeting.title,
              "Phase 8 Daily Standup - Updated",
            );

            const submitted = await request(
              baseUrl,
              `/meetings/${meeting.id}/updates`,
              {
                method: "POST",
                token: member.token,
                body: {
                  yesterday: "Finished the API",
                  today: "Review the UI",
                  blockers: "None",
                  userId: outsider.user._id.toString(),
                  projectId: siblingProject.id,
                },
              },
            );
            assert.equal(submitted.status, 201);
            assert.equal(
              submitted.payload.data.update.userId,
              member.user._id.toString(),
            );
            assert.equal(submitted.payload.data.update.projectId, project.id);
            assert.equal(
              submitted.payload.data.submissionStatus,
              "SUBMITTED",
            );

            const duplicate = await request(
              baseUrl,
              `/meetings/${meeting.id}/updates`,
              {
                method: "POST",
                token: member.token,
                body: {
                  yesterday: "Duplicate",
                  today: "Duplicate",
                  blockers: "",
                },
              },
            );
            assert.equal(duplicate.status, 409);

            const ownUpdate = await request(
              baseUrl,
              `/meetings/${meeting.id}/my-update`,
              { token: member.token },
            );
            assert.equal(ownUpdate.status, 200);
            assert.equal(ownUpdate.payload.data.update.yesterday, "Finished the API");
            const changed = await request(
              baseUrl,
              `/meetings/${meeting.id}/my-update`,
              {
                method: "PATCH",
                token: member.token,
                body: {
                  yesterday: "Finished the API and tests",
                  today: "Review the UI",
                  blockers: "None",
                  userId: outsider.user._id.toString(),
                },
              },
            );
            assert.equal(changed.status, 200);
            assert.equal(
              changed.payload.data.update.yesterday,
              "Finished the API and tests",
            );

            const unauthorizedList = await request(
              baseUrl,
              `/meetings/${meeting.id}/updates`,
              { token: member.token },
            );
            assert.equal(unauthorizedList.status, 403);
            const unauthorizedModify = await request(
              baseUrl,
              `/meetings/${meeting.id}/my-update`,
              {
                method: "PATCH",
                token: otherMember.token,
                body: {
                  yesterday: "Cannot change another member's update",
                  today: "No",
                  blockers: "",
                },
              },
            );
            assert.equal(unauthorizedModify.status, 404);

            const facilitatorList = await request(
              baseUrl,
              `/meetings/${meeting.id}/updates?page=1&limit=10`,
              { token: scrumMaster.token },
            );
            assert.equal(facilitatorList.status, 200);
            assert.equal(facilitatorList.payload.data.updates.length, 1);
            assert.equal(
              facilitatorList.payload.data.memberStatuses.find(
                (status) => status.user.id === member.user._id.toString(),
              ).submitted,
              true,
            );
            assert.equal(
              facilitatorList.payload.data.memberStatuses.find(
                (status) => status.user.id === otherMember.user._id.toString(),
              ).submitted,
              false,
            );
          });

          await t.test("meeting lifecycle, cross-project and inactive-member access are enforced", async () => {
            const foreignMeeting = await request(
              baseUrl,
              `/projects/${siblingProject.id}/meetings`,
              {
                method: "POST",
                token: owner.token,
                body: {
                  title: "Sibling project meeting",
                  scheduledAt: "2027-03-11T09:00:00.000Z",
                },
              },
            );
            assert.equal(foreignMeeting.status, 201);
            siblingMeeting = foreignMeeting.payload.data.meeting;
            const crossProjectRead = await request(
              baseUrl,
              `/meetings/${meeting.id}`,
              { token: adminB.token },
            );
            assert.equal(crossProjectRead.status, 403);
            const crossProjectUpdate = await request(
              baseUrl,
              `/meetings/${meeting.id}/updates`,
              {
                method: "POST",
                token: adminB.token,
                body: {
                  yesterday: "Cross-project",
                  today: "Cross-project",
                  blockers: "",
                },
              },
            );
            assert.equal(crossProjectUpdate.status, 403);
            const siblingRead = await request(
              baseUrl,
              `/meetings/${siblingMeeting.id}`,
              { token: adminB.token },
            );
            assert.equal(siblingRead.status, 200);

            const completed = await request(
              baseUrl,
              `/meetings/${meeting.id}/complete`,
              { method: "POST", token: scrumMaster.token },
            );
            assert.equal(completed.status, 200);
            assert.equal(completed.payload.data.meeting.status, "COMPLETED");
            const editCompleted = await request(
              baseUrl,
              `/meetings/${meeting.id}`,
              {
                method: "PATCH",
                token: scrumMaster.token,
                body: { title: "Cannot edit completed meeting" },
              },
            );
            assert.equal(editCompleted.status, 409);
            const repeatComplete = await request(
              baseUrl,
              `/meetings/${meeting.id}/complete`,
              { method: "POST", token: scrumMaster.token },
            );
            assert.equal(repeatComplete.status, 409);
            const lateSubmit = await request(
              baseUrl,
              `/meetings/${meeting.id}/updates`,
              {
                method: "POST",
                token: otherMember.token,
                body: {
                  yesterday: "Late",
                  today: "Late",
                  blockers: "",
                },
              },
            );
            assert.equal(lateSubmit.status, 409);
            const lateEdit = await request(
              baseUrl,
              `/meetings/${meeting.id}/my-update`,
              {
                method: "PATCH",
                token: member.token,
                body: {
                  yesterday: "Late edit",
                  today: "Late edit",
                  blockers: "",
                },
              },
            );
            assert.equal(lateEdit.status, 409);

            const cancelledMeeting = await request(
              baseUrl,
              `/projects/${project.id}/meetings`,
              {
                method: "POST",
                token: scrumMaster.token,
                body: {
                  title: "Phase 8 Cancelled Meeting",
                  scheduledAt: "2027-03-12T09:00:00.000Z",
                },
              },
            );
            assert.equal(cancelledMeeting.status, 201);
            const cancelled = await request(
              baseUrl,
              `/meetings/${cancelledMeeting.payload.data.meeting.id}/cancel`,
              { method: "POST", token: scrumMaster.token },
            );
            assert.equal(cancelled.status, 200);
            assert.equal(cancelled.payload.data.meeting.status, "CANCELLED");
            const cancelCompleted = await request(
              baseUrl,
              `/meetings/${cancelledMeeting.payload.data.meeting.id}/complete`,
              { method: "POST", token: scrumMaster.token },
            );
            assert.equal(cancelCompleted.status, 409);
            const editCancelled = await request(
              baseUrl,
              `/meetings/${cancelledMeeting.payload.data.meeting.id}`,
              {
                method: "PATCH",
                token: scrumMaster.token,
                body: { title: "Cannot edit cancelled meeting" },
              },
            );
            assert.equal(editCancelled.status, 409);
            const cancelledSubmit = await request(
              baseUrl,
              `/meetings/${cancelledMeeting.payload.data.meeting.id}/updates`,
              {
                method: "POST",
                token: member.token,
                body: {
                  yesterday: "No",
                  today: "No",
                  blockers: "",
                },
              },
            );
            assert.equal(cancelledSubmit.status, 409);

            inactiveMember = await addProjectMember(
              "Phase 8 Inactive Standup Member",
              ["DEVELOPER"],
            );
            const membership = await ProjectMembership.findOne({
              projectId: project.id,
              userId: inactiveMember.user._id,
            });
            const deactivated = await request(
              baseUrl,
              `/projects/${project.id}/members/${membership._id}`,
              {
                method: "PATCH",
                token: owner.token,
                body: { membershipStatus: "SUSPENDED" },
              },
            );
            assert.equal(deactivated.status, 200);
            const inactiveSubmit = await request(
              baseUrl,
              `/meetings/${meeting.id}/updates`,
              {
                method: "POST",
                token: inactiveMember.token,
                body: {
                  yesterday: "Inactive",
                  today: "Inactive",
                  blockers: "",
                },
              },
            );
            assert.equal(inactiveSubmit.status, 403);
          });

          await t.test("concurrent standup submissions are protected by the unique index", async () => {
            const concurrentMeeting = await request(
              baseUrl,
              `/projects/${project.id}/meetings`,
              {
                method: "POST",
                token: scrumMaster.token,
                body: {
                  title: "Phase 8 Concurrent Meeting",
                  scheduledAt: "2027-03-13T09:00:00.000Z",
                },
              },
            );
            assert.equal(concurrentMeeting.status, 201);
            const meetingId = concurrentMeeting.payload.data.meeting.id;
            const attempts = await Promise.all([
              request(baseUrl, `/meetings/${meetingId}/updates`, {
                method: "POST",
                token: otherMember.token,
                body: {
                  yesterday: "Concurrent A",
                  today: "Concurrent A",
                  blockers: "",
                },
              }),
              request(baseUrl, `/meetings/${meetingId}/updates`, {
                method: "POST",
                token: otherMember.token,
                body: {
                  yesterday: "Concurrent B",
                  today: "Concurrent B",
                  blockers: "",
                },
              }),
            ]);
            assert.deepEqual(
              attempts.map((response) => response.status).sort(),
              [201, 409],
            );
            assert.equal(
              await MeetingUpdate.countDocuments({
                meetingId,
                userId: otherMember.user._id,
              }),
              1,
            );
          });
        });

        await t.test("Phase 9 activity and notification APIs preserve project and recipient isolation", async (t) => {
          let assignedMember;
          let reassignedMember;
          let task;

          const addProjectMember = async (name) => {
            const user = await createTestUser(name);
            await createOrRejoinWorkspaceMembership({
              workspaceId: workspaceA.id,
              userId: user.user._id,
            });
            const added = await request(
              baseUrl,
              `/projects/${project.id}/members`,
              {
                method: "POST",
                token: owner.token,
                body: {
                  userId: user.user._id.toString(),
                  roles: ["DEVELOPER"],
                },
              },
            );
            assert.equal(added.status, 201);
            return user;
          };

          await t.test("activity is transactional, append-only and project-scoped", async () => {
            assignedMember = await addProjectMember("Phase 9 Assigned Member");
            reassignedMember = await addProjectMember("Phase 9 Reassigned Member");
            const created = await request(
              baseUrl,
              `/projects/${project.id}/tasks`,
              {
                method: "POST",
                token: owner.token,
                body: {
                  title: "Phase 9 activity task",
                  assigneeId: assignedMember.user._id.toString(),
                },
              },
            );
            assert.equal(created.status, 201);
            task = created.payload.data.task;

            const reassigned = await request(
              baseUrl,
              `/tasks/${task.id}/assignee`,
              {
                method: "PATCH",
                token: owner.token,
                body: { assigneeId: reassignedMember.user._id.toString() },
              },
            );
            assert.equal(reassigned.status, 200);
            const assignmentCount = await Notification.countDocuments({
              recipientId: reassignedMember.user._id,
            });
            const repeatedAssignment = await request(
              baseUrl,
              `/tasks/${task.id}/assignee`,
              {
                method: "PATCH",
                token: owner.token,
                body: { assigneeId: reassignedMember.user._id.toString() },
              },
            );
            assert.equal(repeatedAssignment.status, 200);
            assert.equal(
              await Notification.countDocuments({
                recipientId: reassignedMember.user._id,
              }),
              assignmentCount,
            );

            const statusUpdated = await request(
              baseUrl,
              `/tasks/${task.id}/status`,
              {
                method: "PATCH",
                token: owner.token,
                body: { status: "IN_PROGRESS" },
              },
            );
            assert.equal(statusUpdated.status, 200);
            const readOnlyActivityCount = await ActivityLog.countDocuments({
              projectId: project.id,
            });
            const activityResponse = await request(
              baseUrl,
              `/projects/${project.id}/activities?page=1&limit=2`,
              { token: owner.token },
            );
            assert.equal(activityResponse.status, 200);
            assert.equal(activityResponse.payload.data.activities.length, 2);
            assert.ok(activityResponse.payload.data.pagination.total > 2);
            const taskActivities = await request(
              baseUrl,
              `/projects/${project.id}/activities?entityType=TASK&page=1&limit=100`,
              { token: owner.token },
            );
            assert.equal(taskActivities.status, 200);
            const loggedActions = taskActivities.payload.data.activities.map(
              (activity) => activity.action,
            );
            assert.ok(loggedActions.includes("TASK_CREATED"));
            assert.ok(loggedActions.includes("TASK_ASSIGNED"));
            assert.ok(loggedActions.includes("TASK_REASSIGNED"));
            assert.ok(loggedActions.includes("TASK_STATUS_CHANGED"));
            const createdActivity = taskActivities.payload.data.activities.find(
              (activity) =>
                activity.entityId === task.id &&
                activity.action === "TASK_CREATED",
            );
            assert.equal(
              createdActivity.actorId,
              owner.user._id.toString(),
            );
            assert.equal(createdActivity.description.includes(task.title), false);

            const memberActivity = await request(
              baseUrl,
              `/projects/${project.id}/activities?entityType=PROJECT_MEMBER`,
              { token: assignedMember.token },
            );
            assert.equal(memberActivity.status, 200);
            const hiddenStandupActivity = await request(
              baseUrl,
              `/projects/${project.id}/activities?entityType=MEETING_UPDATE`,
              { token: assignedMember.token },
            );
            assert.equal(hiddenStandupActivity.status, 403);
            const workspaceAdminDenied = await request(
              baseUrl,
              `/projects/${project.id}/activities`,
              { token: adminA.token },
            );
            assert.equal(workspaceAdminDenied.status, 403);
            const crossProjectDenied = await request(
              baseUrl,
              `/projects/${project.id}/activities`,
              { token: adminB.token },
            );
            assert.equal(crossProjectDenied.status, 403);
            assert.equal(
              await ActivityLog.countDocuments({ projectId: project.id }),
              readOnlyActivityCount,
            );

            const beforeFailedOperation = await ActivityLog.countDocuments({
              projectId: project.id,
            });
            const failedWrite = await request(
              baseUrl,
              `/tasks/${task.id}/status`,
              {
                method: "PATCH",
                token: adminB.token,
                body: { status: "DONE" },
              },
            );
            assert.equal(failedWrite.status, 403);
            assert.equal(
              await ActivityLog.countDocuments({ projectId: project.id }),
              beforeFailedOperation,
            );

            const unsupportedUpdate = await request(
              baseUrl,
              `/projects/${project.id}/activities/${createdActivity.id}`,
              {
                method: "PATCH",
                token: owner.token,
                body: { description: "Must remain immutable" },
              },
            );
            assert.equal(unsupportedUpdate.status, 404);
            const unsupportedDelete = await request(
              baseUrl,
              `/projects/${project.id}/activities/${createdActivity.id}`,
              { method: "DELETE", token: owner.token },
            );
            assert.equal(unsupportedDelete.status, 404);
          });

          await t.test("notifications are private, deduplicated and read idempotently", async () => {
            const ownerNotificationCount = await Notification.countDocuments({
              recipientId: owner.user._id,
            });
            const selfAssignedTask = await request(
              baseUrl,
              `/projects/${project.id}/tasks`,
              {
                method: "POST",
                token: owner.token,
                body: {
                  title: "Phase 9 self assignment",
                  assigneeId: owner.user._id.toString(),
                },
              },
            );
            assert.equal(selfAssignedTask.status, 201);
            assert.equal(
              await Notification.countDocuments({
                recipientId: owner.user._id,
              }),
              ownerNotificationCount,
            );

            const assignedList = await request(
              baseUrl,
              "/notifications?page=1&limit=10",
              { token: assignedMember.token },
            );
            assert.equal(assignedList.status, 200);
            assert.equal(
              assignedList.payload.data.notifications.length,
              2,
            );
            const assignedTaskNotice =
              assignedList.payload.data.notifications.find(
                (notification) => notification.type === "TASK_ASSIGNED",
              );
            assert.ok(assignedTaskNotice);
            assert.equal(
              assignedTaskNotice.projectId,
              project.id,
            );
            const assignedCount = await request(
              baseUrl,
              "/notifications/unread-count",
              { token: assignedMember.token },
            );
            assert.equal(assignedCount.payload.data.unreadCount, 2);

            const reassignedList = await request(
              baseUrl,
              "/notifications?page=1&limit=10",
              { token: reassignedMember.token },
            );
            assert.equal(reassignedList.status, 200);
            assert.equal(
              reassignedList.payload.data.notifications.length,
              2,
            );
            assert.ok(
              reassignedList.payload.data.notifications.some(
                (notification) => notification.type === "TASK_REASSIGNED",
              ),
            );
            assert.equal(
              reassignedList.payload.data.notifications.some(
                (notification) =>
                  notification.id === assignedTaskNotice.id,
              ),
              false,
            );
            const privateRead = await request(
              baseUrl,
              `/notifications/${assignedTaskNotice.id}/read`,
              { method: "PATCH", token: owner.token },
            );
            assert.equal(privateRead.status, 404);

            const markedRead = await request(
              baseUrl,
              `/notifications/${assignedTaskNotice.id}/read`,
              { method: "PATCH", token: assignedMember.token },
            );
            assert.equal(markedRead.status, 200);
            assert.equal(markedRead.payload.data.notification.isRead, true);
            const firstReadAt = markedRead.payload.data.notification.readAt;
            const markedReadAgain = await request(
              baseUrl,
              `/notifications/${assignedTaskNotice.id}/read`,
              { method: "PATCH", token: assignedMember.token },
            );
            assert.equal(
              markedReadAgain.payload.data.notification.readAt,
              firstReadAt,
            );
            const markedAll = await request(
              baseUrl,
              "/notifications/read-all",
              { method: "PATCH", token: assignedMember.token },
            );
            assert.equal(markedAll.status, 200);
            assert.equal(markedAll.payload.data.modifiedCount, 1);
            const markedAllAgain = await request(
              baseUrl,
              "/notifications/read-all",
              { method: "PATCH", token: assignedMember.token },
            );
            assert.equal(markedAllAgain.payload.data.modifiedCount, 0);
            const finalCount = await request(
              baseUrl,
              "/notifications/unread-count",
              { token: assignedMember.token },
            );
            assert.equal(finalCount.payload.data.unreadCount, 0);
          });
        });
      });
    } finally {
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
      if (mongoose.connection.readyState === 1) {
        try {
          await Promise.all([
            AuthSession.deleteMany({}),
            Task.deleteMany({}),
            Sprint.deleteMany({}),
            MeetingUpdate.deleteMany({}),
            Meeting.deleteMany({}),
            Notification.deleteMany({}),
            ActivityLog.collection.deleteMany({}),
            ProjectInvitation.deleteMany({}),
            ProjectMembership.deleteMany({}),
            Project.deleteMany({}),
            WorkspaceInvitation.deleteMany({}),
            WorkspaceJoinRequest.deleteMany({}),
            WorkspaceMembership.deleteMany({}),
            Workspace.deleteMany({}),
            User.deleteMany({}),
          ]);
        } finally {
          await mongoose.disconnect();
        }
      } else if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
      if (originalSecret === undefined) {
        delete process.env.JWT_ACCESS_SECRET;
      } else {
        process.env.JWT_ACCESS_SECRET = originalSecret;
      }
      if (originalMongoUri === undefined) {
        delete process.env.MONGODB_URI;
      } else {
        process.env.MONGODB_URI = originalMongoUri;
      }
    }
  },
);
