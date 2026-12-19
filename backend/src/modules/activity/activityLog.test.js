import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import ActivityLog, {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
} from "./activityLog.model.js";
import { parseActivityListQuery } from "./activityLog.validation.js";

const validActivity = () => ({
  workspaceId: new mongoose.Types.ObjectId(),
  projectId: new mongoose.Types.ObjectId(),
  actorId: new mongoose.Types.ObjectId(),
  action: "TASK_CREATED",
  entityType: "TASK",
  entityId: new mongoose.Types.ObjectId(),
  description: "Created task AP-1.",
  eventKey: "test-operation:task-created",
});

test("activity log validates tenant, actor, action and entity references", async () => {
  await new ActivityLog(validActivity()).validate();
  const missing = new ActivityLog({});
  await assert.rejects(missing.validate(), (error) => {
    for (const field of [
      "workspaceId",
      "projectId",
      "actorId",
      "action",
      "entityType",
      "entityId",
      "description",
      "eventKey",
    ]) {
      assert.ok(error.errors[field], `${field} is required`);
    }
    return true;
  });
  const invalidAction = new ActivityLog({
    ...validActivity(),
    action: "SECRET_EXPOSED",
  });
  await assert.rejects(invalidAction.validate(), (error) => {
    assert.ok(error.errors.action);
    return true;
  });
  assert.ok(ACTIVITY_ACTIONS.includes("PROJECT_CREATED"));
  assert.ok(ACTIVITY_ENTITY_TYPES.includes("MEETING_UPDATE"));
});

test("activity records block document and query mutation operations", async () => {
  const activity = new ActivityLog(validActivity());
  activity.isNew = false;
  await assert.rejects(activity.save(), /append-only/);
  await assert.rejects(
    ActivityLog.updateOne(
      { _id: activity._id },
      { $set: { description: "Changed" } },
    ).exec(),
    /append-only/,
  );
  await assert.rejects(
    ActivityLog.deleteMany({ _id: activity._id }).exec(),
    /append-only/,
  );
});

test("activity indexes support project/workspace chronology and operation dedupe", () => {
  const indexes = ActivityLog.schema.indexes();
  assert.ok(
    indexes.some(
      ([fields]) =>
        fields.projectId === 1 &&
        fields.createdAt === -1 &&
        fields._id === -1,
    ),
  );
  assert.ok(
    indexes.some(
      ([fields]) =>
        fields.workspaceId === 1 &&
        fields.createdAt === -1 &&
        fields._id === -1,
    ),
  );
  assert.ok(
    indexes.some(
      ([fields, options]) =>
        fields.eventKey === 1 && options.unique === true,
    ),
  );
});

test("activity listing query validates action/entity filters and pagination", () => {
  assert.deepEqual(
    parseActivityListQuery({
      page: "2",
      limit: "10",
      entityType: "task",
      action: "task_created",
    }),
    {
      page: 2,
      limit: 10,
      entityType: "TASK",
      action: "TASK_CREATED",
    },
  );
  assert.throws(
    () => parseActivityListQuery({ entityType: "PASSWORD" }),
    { statusCode: 400 },
  );
  assert.throws(
    () => parseActivityListQuery({ action: "PASSWORD_EXPORTED" }),
    { statusCode: 400 },
  );
});
