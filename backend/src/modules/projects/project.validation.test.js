import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeProjectKey,
  parseAddProjectMember,
  parseCreateProject,
  parseCreateProjectInvitation,
  parseProjectMemberRoleUpdate,
  parseProjectUpdate,
} from "./project.validation.js";
import Project from "./project.model.js";
import ProjectInvitation from "./projectInvitation.model.js";
import ProjectMembership, { PROJECT_ROLES } from "./projectMembership.model.js";
import {
  canInviteToProject,
  canManageProjectMembers,
  PROJECT_CAPABILITIES,
  rolesHaveProjectCapability,
} from "./project.permissions.js";

test("project creation normalizes keys and ignores client authority fields", () => {
  assert.deepEqual(
    parseCreateProject({
      name: "  Mobile App ",
      key: " mob1 ",
      description: "  Delivery app ",
      workspaceId: "untrusted",
      createdBy: "untrusted",
      status: "ARCHIVED",
    }),
    {
      name: "Mobile App",
      key: "MOB1",
      description: "Delivery app",
    },
  );
  assert.equal(normalizeProjectKey("ss"), "SS");
  assert.throws(() => normalizeProjectKey("1S"), { statusCode: 400 });
  assert.throws(() => normalizeProjectKey("A"), { statusCode: 400 });
  assert.throws(
    () => parseCreateProject({ name: "x", key: "BAD-KEY" }),
    { statusCode: 400 },
  );
});

test("project updates accept editable fields and archive-only lifecycle", () => {
  assert.deepEqual(
    parseProjectUpdate({ description: "Updated", status: "ARCHIVED" }),
    { description: "Updated", status: "ARCHIVED" },
  );
  assert.throws(() => parseProjectUpdate({ status: "ACTIVE" }), {
    statusCode: 400,
  });
  assert.throws(() => parseProjectUpdate({ createdBy: "untrusted" }), {
    statusCode: 400,
  });
});

test("project member and invitation roles validate multiple permitted roles", () => {
  const memberId = "0123456789abcdef01234567";
  assert.deepEqual(
    parseAddProjectMember({
      userId: memberId,
      roles: ["DEVELOPER", "TESTER"],
      membershipStatus: "REMOVED",
    }),
    { userId: memberId, roles: ["DEVELOPER", "TESTER"] },
  );
  assert.deepEqual(
    parseProjectMemberRoleUpdate({
      addRoles: ["SCRUM_MASTER"],
      removeRoles: ["TESTER"],
    }),
    { addRoles: ["SCRUM_MASTER"], removeRoles: ["TESTER"] },
  );
  assert.deepEqual(
    parseCreateProjectInvitation({
      invitedEmail: " MEMBER@EXAMPLE.TEST ",
      roles: ["PRODUCT_OWNER"],
    }),
    { invitedEmail: "member@example.test", roles: ["PRODUCT_OWNER"] },
  );
  assert.throws(
    () => parseAddProjectMember({ userId: memberId, roles: ["OWNER"] }),
    { statusCode: 400 },
  );
  assert.throws(
    () => parseCreateProjectInvitation({
      invitedEmail: "member@example.test",
      roles: ["DEVELOPER", "DEVELOPER"],
    }),
    { statusCode: 400 },
  );
});

test("project roles keep workspace administration separate from project access", () => {
  assert.equal(
    rolesHaveProjectCapability(["DEVELOPER"], PROJECT_CAPABILITIES.VIEW),
    true,
  );
  assert.equal(
    rolesHaveProjectCapability(["DEVELOPER"], PROJECT_CAPABILITIES.UPDATE),
    false,
  );
  assert.equal(
    rolesHaveProjectCapability(["PROJECT_MANAGER"], PROJECT_CAPABILITIES.UPDATE),
    true,
  );
  assert.equal(
    canManageProjectMembers({ roles: [], workspaceRole: "ADMIN" }),
    true,
  );
  assert.equal(
    canInviteToProject({ roles: [], workspaceRole: "ADMIN" }),
    true,
  );
  assert.equal(
    rolesHaveProjectCapability([], PROJECT_CAPABILITIES.VIEW),
    false,
  );
  assert.equal(
    rolesHaveProjectCapability(
      ["PRODUCT_OWNER"],
      PROJECT_CAPABILITIES.MANAGE_BACKLOG,
    ),
    true,
  );
  assert.equal(
    rolesHaveProjectCapability(
      ["DEVELOPER"],
      PROJECT_CAPABILITIES.MANAGE_BACKLOG,
    ),
    false,
  );
  assert.equal(
    rolesHaveProjectCapability(
      ["DEVELOPER"],
      PROJECT_CAPABILITIES.UPDATE_TASK_STATUS,
    ),
    true,
  );
  assert.equal(
    rolesHaveProjectCapability(
      ["PRODUCT_OWNER"],
      PROJECT_CAPABILITIES.MANAGE_SPRINTS,
    ),
    true,
  );
  assert.equal(
    rolesHaveProjectCapability(
      ["PRODUCT_OWNER"],
      PROJECT_CAPABILITIES.CONTROL_SPRINT_LIFECYCLE,
    ),
    false,
  );
  assert.equal(
    rolesHaveProjectCapability(
      ["SCRUM_MASTER"],
      PROJECT_CAPABILITIES.CONTROL_SPRINT_LIFECYCLE,
    ),
    true,
  );
  assert.equal(
    rolesHaveProjectCapability(
      ["DEVELOPER"],
      PROJECT_CAPABILITIES.MANAGE_SPRINTS,
    ),
    false,
  );
  assert.equal(
    rolesHaveProjectCapability(
      ["PROJECT_MANAGER"],
      PROJECT_CAPABILITIES.MANAGE_MEETINGS,
    ),
    true,
  );
  assert.equal(
    rolesHaveProjectCapability(
      ["SCRUM_MASTER"],
      PROJECT_CAPABILITIES.MANAGE_MEETINGS,
    ),
    true,
  );
  assert.equal(
    rolesHaveProjectCapability(
      ["DEVELOPER"],
      PROJECT_CAPABILITIES.VIEW_MEETING_UPDATES,
    ),
    false,
  );
});

test("project models declare tenant-scoped unique membership and invitation indexes", () => {
  const projectIndexes = Project.schema.indexes().map(([fields]) => fields);
  const membershipIndexes = ProjectMembership.schema
    .indexes()
    .map(([fields]) => fields);
  const invitationIndexes = ProjectInvitation.schema
    .indexes()
    .map(([fields]) => fields);

  assert.ok(
    projectIndexes.some(
      (fields) => fields.workspaceId === 1 && fields.key === 1,
    ),
  );
  assert.ok(
    membershipIndexes.some(
      (fields) => fields.projectId === 1 && fields.userId === 1,
    ),
  );
  assert.ok(
    invitationIndexes.some(
      (fields) => fields.projectId === 1 && fields.invitedEmail === 1,
    ),
  );
  assert.deepEqual(PROJECT_ROLES, [
    "PROJECT_MANAGER",
    "SCRUM_MASTER",
    "PRODUCT_OWNER",
    "DEVELOPER",
    "TESTER",
  ]);
  assert.equal(ProjectInvitation.schema.path("tokenHash").options.select, false);
});
