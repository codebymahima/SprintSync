import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import Notification, { NOTIFICATION_TYPES } from "./notification.model.js";
import { parseNotificationListQuery } from "./notification.validation.js";

const validNotification = () => ({
  recipientId: new mongoose.Types.ObjectId(),
  workspaceId: new mongoose.Types.ObjectId(),
  projectId: new mongoose.Types.ObjectId(),
  type: "TASK_ASSIGNED",
  title: "Task assigned",
  message: "You were assigned task AP-1.",
  relatedEntityType: "TASK",
  relatedEntityId: new mongoose.Types.ObjectId(),
  dedupeKey: "operation:recipient:TASK_ASSIGNED",
});

test("notification model requires recipient scope and valid notification type", async () => {
  await new Notification(validNotification()).validate();
  const missing = new Notification({});
  await assert.rejects(missing.validate(), (error) => {
    for (const field of [
      "recipientId",
      "workspaceId",
      "type",
      "title",
      "message",
      "dedupeKey",
    ]) {
      assert.ok(error.errors[field], `${field} is required`);
    }
    return true;
  });
  const invalidType = new Notification({
    ...validNotification(),
    type: "EMAIL_SENT",
  });
  await assert.rejects(invalidType.validate(), (error) => {
    assert.ok(error.errors.type);
    return true;
  });
  assert.ok(NOTIFICATION_TYPES.includes("PROJECT_MEMBER_ADDED"));
});

test("workspace join-request notifications use the workspace-scoped entity type", async () => {
  const notification = new Notification({
    ...validNotification(),
    projectId: null,
    type: "WORKSPACE_JOIN_REQUEST",
    relatedEntityType: "WORKSPACE_JOIN_REQUEST",
  });
  await notification.validate();
  assert.ok(NOTIFICATION_TYPES.includes("WORKSPACE_JOIN_REQUEST"));
});

test("notification indexes support private chronological and unread queries", () => {
  const indexes = Notification.schema.indexes();
  assert.ok(
    indexes.some(
      ([fields]) =>
        fields.recipientId === 1 &&
        fields.createdAt === -1 &&
        fields._id === -1,
    ),
  );
  assert.ok(
    indexes.some(
      ([fields]) =>
        fields.recipientId === 1 &&
        fields.isRead === 1 &&
        fields.createdAt === -1,
    ),
  );
  assert.ok(
    indexes.some(
      ([fields, options]) =>
        fields.dedupeKey === 1 && options.unique === true,
    ),
  );
});

test("notification list query validates recipient filters and pagination", () => {
  assert.deepEqual(
    parseNotificationListQuery({
      page: "3",
      limit: "20",
      isRead: "false",
    }),
    { page: 3, limit: 20, isRead: false },
  );
  assert.throws(
    () => parseNotificationListQuery({ isRead: "unread" }),
    { statusCode: 400 },
  );
});
