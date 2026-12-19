import assert from "node:assert/strict";
import test from "node:test";
import Sprint, { SPRINT_STATUSES } from "./sprint.model.js";
import {
  parseCreateSprint,
  parseMoveSprintTasks,
  parseSprintListQuery,
  parseSprintUpdate,
  parseTaskIds,
} from "./sprint.validation.js";

const validSprint = () => ({
  projectId: "0123456789abcdef01234567",
  name: "Sprint One",
  startDate: new Date("2027-01-01T00:00:00.000Z"),
  endDate: new Date("2027-01-14T00:00:00.000Z"),
  createdBy: "1123456789abcdef01234567",
});

test("sprint model requires project, name, dates and creator", async () => {
  const sprint = new Sprint({});
  await assert.rejects(sprint.validate(), (error) => {
    assert.ok(error.errors.projectId);
    assert.ok(error.errors.name);
    assert.ok(error.errors.startDate);
    assert.ok(error.errors.endDate);
    assert.ok(error.errors.createdBy);
    return true;
  });
});

test("sprint model validates status and date range", async () => {
  const invalidStatus = new Sprint({ ...validSprint(), status: "PAUSED" });
  await assert.rejects(invalidStatus.validate(), (error) => {
    assert.ok(error.errors.status);
    return true;
  });
  const invalidDates = new Sprint({
    ...validSprint(),
    endDate: new Date("2027-01-01T00:00:00.000Z"),
  });
  await assert.rejects(invalidDates.validate(), (error) => {
    assert.ok(error.errors.endDate);
    return true;
  });
  assert.deepEqual(SPRINT_STATUSES, [
    "PLANNED",
    "ACTIVE",
    "COMPLETED",
    "CANCELLED",
  ]);
});

test("sprint model rejects malformed project and creator references", async () => {
  const invalidProject = new Sprint({
    ...validSprint(),
    projectId: "not-an-object-id",
  });
  await assert.rejects(invalidProject.validate(), (error) => {
    assert.ok(error.errors.projectId);
    return true;
  });

  const invalidCreator = new Sprint({
    ...validSprint(),
    createdBy: "not-an-object-id",
  });
  await assert.rejects(invalidCreator.validate(), (error) => {
    assert.ok(error.errors.createdBy);
    return true;
  });
});

test("sprint indexes scope listings and enforce one active sprint per project", () => {
  const indexes = Sprint.schema.indexes().map(([fields, options]) => ({
    fields,
    options,
  }));
  assert.ok(
    indexes.some(
      ({ fields }) =>
        fields.projectId === 1 &&
        fields.status === 1 &&
        fields.startDate === 1,
    ),
  );
  assert.ok(
    indexes.some(
      ({ fields, options }) =>
        fields.projectId === 1 &&
        options.unique === true &&
        options.partialFilterExpression?.status === "ACTIVE",
    ),
  );
});

test("sprint creation normalizes input and ignores client authority fields", () => {
  const sprint = parseCreateSprint({
    name: "  Sprint One ",
    goal: "  Improve checkout ",
    startDate: "2027-01-01",
    endDate: "2027-01-14",
    projectId: "untrusted",
    createdBy: "untrusted",
    status: "ACTIVE",
  });
  assert.equal(sprint.name, "Sprint One");
  assert.equal(sprint.goal, "Improve checkout");
  assert.equal(sprint.startDate.toISOString(), "2027-01-01T00:00:00.000Z");
  assert.equal(sprint.endDate.toISOString(), "2027-01-14T00:00:00.000Z");
  assert.equal("projectId" in sprint, false);
  assert.equal("createdBy" in sprint, false);
  assert.equal("status" in sprint, false);
  assert.throws(
    () => parseCreateSprint({
      name: "Invalid",
      startDate: "2027-02-14",
      endDate: "2027-02-14",
    }),
    { statusCode: 400 },
  );
  assert.throws(
    () => parseCreateSprint({
      name: "Invalid",
      startDate: "2027-02-30",
      endDate: "2027-03-10",
    }),
    { statusCode: 400 },
  );
});

test("only planned sprint details are parsed and lifecycle fields are ignored", () => {
  assert.deepEqual(
    parseSprintUpdate({
      name: "Sprint Revised",
      status: "COMPLETED",
      createdBy: "untrusted",
    }),
    { name: "Sprint Revised" },
  );
  assert.throws(
    () => parseSprintUpdate({ startDate: "2027-02-10", endDate: "2027-02-01" }),
    { statusCode: 400 },
  );
  assert.throws(() => parseSprintUpdate({ status: "ACTIVE" }), {
    statusCode: 400,
  });
});

test("sprint list and bulk task validators enforce enums and unique IDs", () => {
  assert.deepEqual(parseSprintListQuery({ status: "planned", limit: "50" }), {
    page: 1,
    limit: 50,
    status: "PLANNED",
  });
  assert.throws(() => parseSprintListQuery({ status: ["ACTIVE"] }), {
    statusCode: 400,
  });
  const taskId = "2123456789abcdef01234567";
  assert.deepEqual(parseTaskIds({ taskIds: [taskId] }), { taskIds: [taskId] });
  assert.throws(() => parseTaskIds({ taskIds: [taskId, taskId] }), {
    statusCode: 400,
  });
  assert.deepEqual(
    parseMoveSprintTasks({
      taskIds: [taskId],
      sourceSprintId: "3123456789abcdef01234567",
    }),
    {
      taskIds: [taskId],
      sourceSprintId: "3123456789abcdef01234567",
    },
  );
});
