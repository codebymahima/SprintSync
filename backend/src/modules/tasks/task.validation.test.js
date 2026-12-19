import assert from "node:assert/strict";
import test from "node:test";
import Task, {
  STORY_POINTS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_TYPES,
} from "./task.model.js";
import {
  parseBacklogReorder,
  parseCreateTask,
  parseTaskAssigneeUpdate,
  parseTaskDetailsUpdate,
  parseTaskListQuery,
  parseTaskStatusUpdate,
} from "./task.validation.js";

const validTask = () => ({
  projectId: "0123456789abcdef01234567",
  taskKey: "AP-1",
  title: "Implement sign in",
  reporterId: "1123456789abcdef01234567",
  backlogOrder: 1024,
});

test("task model requires project, task key, title, reporter and stable order", async () => {
  const task = new Task({});
  await assert.rejects(task.validate(), (error) => {
    assert.ok(error.errors.projectId);
    assert.ok(error.errors.taskKey);
    assert.ok(error.errors.title);
    assert.ok(error.errors.reporterId);
    assert.ok(error.errors.backlogOrder);
    return true;
  });
});

test("task model enforces exact enum and story-point values", async () => {
  for (const [field, value] of [
    ["type", "EPIC"],
    ["priority", "URGENT"],
    ["status", "BLOCKED"],
    ["storyPoints", 4],
  ]) {
    const task = new Task({ ...validTask(), [field]: value });
    await assert.rejects(task.validate(), (error) => {
      assert.ok(error.errors[field]);
      return true;
    });
  }
  assert.deepEqual(TASK_TYPES, [
    "USER_STORY",
    "TASK",
    "BUG",
    "TECHNICAL_DEBT",
    "IMPROVEMENT",
  ]);
  assert.deepEqual(TASK_PRIORITIES, ["LOW", "MEDIUM", "HIGH", "CRITICAL"]);
  assert.deepEqual(TASK_STATUSES, ["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"]);
  assert.deepEqual(STORY_POINTS, [1, 2, 3, 5, 8, 13]);
});

test("task model rejects malformed task keys and fractional backlog positions", async () => {
  for (const [field, value] of [
    ["taskKey", "bad key"],
    ["backlogOrder", 1.5],
  ]) {
    const task = new Task({ ...validTask(), [field]: value });
    await assert.rejects(task.validate(), (error) => {
      assert.ok(error.errors[field]);
      return true;
    });
  }
});

test("task indexes scope keys and backlog ordering to projects", () => {
  const indexes = Task.schema.indexes().map(([fields, options]) => ({
    fields,
    options,
  }));
  assert.ok(
    indexes.some(
      ({ fields, options }) =>
        fields.projectId === 1 &&
        fields.taskKey === 1 &&
        options.unique === true,
    ),
  );
  assert.ok(
    indexes.some(
      ({ fields }) =>
        fields.projectId === 1 &&
        fields.sprintId === 1 &&
        fields.backlogOrder === 1,
    ),
  );
});

test("task creation applies safe defaults and ignores client authority fields", () => {
  assert.deepEqual(
    parseCreateTask({
      title: "  Ship feature ",
      projectId: "untrusted",
      reporterId: "untrusted",
      taskKey: "EVIL-1",
      backlogOrder: -1,
    }),
    {
      title: "Ship feature",
      description: "",
      type: "TASK",
      priority: "MEDIUM",
      status: "TODO",
      storyPoints: null,
      assigneeId: null,
      dueDate: null,
      acceptanceCriteria: "",
    },
  );
  assert.throws(
    () => parseCreateTask({ title: "Task", sprintId: "0123456789abcdef01234567" }),
    { statusCode: 400 },
  );
  assert.throws(() => parseCreateTask({ title: "  " }), {
    statusCode: 400,
  });
});

test("task validation rejects invalid enum, date, and story point inputs", () => {
  assert.throws(
    () => parseCreateTask({ title: "Task", type: "EPIC" }),
    { statusCode: 400 },
  );
  assert.throws(
    () => parseTaskDetailsUpdate({ priority: "URGENT" }),
    { statusCode: 400 },
  );
  assert.throws(
    () => parseTaskDetailsUpdate({ dueDate: "2026-02-30" }),
    { statusCode: 400 },
  );
  assert.throws(
    () => parseTaskDetailsUpdate({ storyPoints: 4 }),
    { statusCode: 400 },
  );
  assert.throws(() => parseTaskStatusUpdate({ status: "BLOCKED" }), {
    statusCode: 400,
  });
  assert.throws(() => parseTaskAssigneeUpdate({ assigneeId: "invalid" }), {
    statusCode: 400,
  });
});

test("task list validation supports filters, pagination, and safe search length", () => {
  assert.deepEqual(
    parseTaskListQuery({
      page: "2",
      limit: "50",
      status: "in_progress",
      priority: "high",
      type: "bug",
      assigneeId: "unassigned",
      q: " sign in ",
    }),
    {
      page: 2,
      limit: 50,
      filters: {
        status: "IN_PROGRESS",
        priority: "HIGH",
        type: "BUG",
        assigneeId: null,
        q: "sign in",
      },
    },
  );
  assert.throws(
    () => parseTaskListQuery({ q: "x".repeat(101) }),
    { statusCode: 400 },
  );
});

test("backlog reorder rejects duplicate, malformed and overlapping IDs", () => {
  const first = "0123456789abcdef01234567";
  const second = "1123456789abcdef01234567";
  assert.deepEqual(parseBacklogReorder({ taskIds: [first], beforeTaskId: second }), {
    taskIds: [first],
    beforeTaskId: second,
  });
  assert.throws(() => parseBacklogReorder({ taskIds: [first, first] }), {
    statusCode: 400,
  });
  assert.throws(() => parseBacklogReorder({ taskIds: ["bad"] }), {
    statusCode: 400,
  });
  assert.throws(
    () => parseBacklogReorder({ taskIds: [first], beforeTaskId: first }),
    { statusCode: 400 },
  );
});
