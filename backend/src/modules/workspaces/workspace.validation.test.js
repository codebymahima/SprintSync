import assert from "node:assert/strict";
import test from "node:test";
import Workspace from "./workspace.model.js";
import WorkspaceMembership from "./workspaceMembership.model.js";
import {
  normalizeEmployeeId,
  parseCreateWorkspace,
  parseMemberPagination,
  parseMembershipUpdate,
  parseWorkspaceUpdate,
  slugifyWorkspaceName,
  workspaceSlugCandidate,
} from "./workspace.validation.js";

test("workspace names generate normalized slugs and collision suffixes", () => {
  const slug = slugifyWorkspaceName("  Café & Product Team  ");

  assert.equal(slug, "cafe-product-team");
  assert.equal(workspaceSlugCandidate(slug, 0), slug);
  assert.equal(workspaceSlugCandidate(slug, 1), "cafe-product-team-2");
});

test("workspace creation validation requires owner employee ID when configured", () => {
  assert.throws(
    () =>
      parseCreateWorkspace({
        name: "Product Team",
        employeeIdRequired: null,
      }),
    { statusCode: 400 },
  );
  assert.throws(
    () =>
      parseCreateWorkspace({
        name: "Product Team",
        employeeIdRequired: true,
      }),
    { statusCode: 400 },
  );
  assert.deepEqual(
    parseCreateWorkspace({
      name: "  Product Team ",
      description: "  Scrum team ",
      employeeIdRequired: true,
      employeeId: " emp_01 ",
      ownerId: "untrusted",
      workspaceRole: "ADMIN",
    }),
    {
      name: "Product Team",
      description: "Scrum team",
      employeeIdRequired: true,
      employeeId: "EMP_01",
    },
  );
});

test("workspace settings only accept supported validated fields", () => {
  assert.deepEqual(
    parseWorkspaceUpdate({
      description: " Updated ",
      ownerId: "untrusted",
      status: "ARCHIVED",
    }),
    { description: "Updated" },
  );
  assert.throws(() => parseWorkspaceUpdate({ ownerId: "untrusted" }), {
    statusCode: 400,
  });
});

test("employee IDs are trimmed, normalized and constrained", () => {
  assert.equal(normalizeEmployeeId("  ab_12.x "), "AB_12.X");
  assert.throws(() => normalizeEmployeeId("ID with spaces"), {
    statusCode: 400,
  });
});

test("membership changes reject owner assignment and privilege fields", () => {
  assert.throws(
    () => parseMembershipUpdate({ workspaceRole: "OWNER" }),
    { statusCode: 400 },
  );
  assert.deepEqual(
    parseMembershipUpdate({
      workspaceRole: "ADMIN",
      userId: "untrusted",
      membershipStatus: "ACTIVE",
    }),
    { workspaceRole: "ADMIN", membershipStatus: "ACTIVE" },
  );
});

test("member pagination validates bounds", () => {
  assert.deepEqual(parseMemberPagination({ page: "2", limit: "50" }), {
    page: 2,
    limit: 50,
  });
  assert.throws(() => parseMemberPagination({ limit: "101" }), {
    statusCode: 400,
  });
});

test("models declare tenant-scoped unique indexes and membership query indexes", () => {
  const workspaceIndexes = Workspace.schema.indexes();
  const membershipIndexes = WorkspaceMembership.schema.indexes();
  const slugIndex = workspaceIndexes.find(([keys]) => keys.slug === 1);
  const membershipIndex = membershipIndexes.find(
    ([keys]) => keys.workspaceId === 1 && keys.userId === 1,
  );
  const employeeIndex = membershipIndexes.find(
    ([keys]) => keys.workspaceId === 1 && keys.employeeId === 1,
  );
  const userStatusIndex = membershipIndexes.find(
    ([keys]) => keys.userId === 1 && keys.membershipStatus === 1,
  );

  assert.equal(slugIndex[1].unique, true);
  assert.equal(membershipIndex[1].unique, true);
  assert.equal(employeeIndex[1].unique, true);
  assert.deepEqual(employeeIndex[1].partialFilterExpression, {
    employeeId: { $type: "string" },
  });
  assert.ok(userStatusIndex);
  assert.equal(new WorkspaceMembership({ employeeId: " emp-7 " }).employeeId, "EMP-7");
});
