import mongoose from "mongoose";

export const NOTIFICATION_TYPES = Object.freeze([
  "PROJECT_MEMBER_ADDED",
  "TASK_ASSIGNED",
  "TASK_REASSIGNED",
  "WORKSPACE_JOIN_REQUEST",
]);

const notificationSchema = new mongoose.Schema(
  {
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      default: null,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 120,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 300,
    },
    relatedEntityType: {
      type: String,
      enum: ["PROJECT", "TASK", "SPRINT", "MEETING", "WORKSPACE_JOIN_REQUEST"],
      default: null,
    },
    relatedEntityId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    isRead: {
      type: Boolean,
      default: false,
      required: true,
    },
    readAt: {
      type: Date,
      default: null,
    },
    dedupeKey: {
      type: String,
      required: true,
      select: false,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

notificationSchema.index(
  { recipientId: 1, createdAt: -1, _id: -1 },
  { name: "notifications_by_recipient_newest" },
);
notificationSchema.index(
  { recipientId: 1, isRead: 1, createdAt: -1, _id: -1 },
  { name: "notifications_by_recipient_read_state" },
);
notificationSchema.index(
  { dedupeKey: 1 },
  { unique: true, name: "uniq_notification_dedupe_key" },
);

const Notification = mongoose.model("Notification", notificationSchema);

export default Notification;
