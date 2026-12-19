import mongoose from "mongoose";

export const ACTIVITY_ENTITY_TYPES = Object.freeze([
  "PROJECT",
  "PROJECT_MEMBER",
  "PROJECT_INVITATION",
  "TASK",
  "SPRINT",
  "MEETING",
  "MEETING_UPDATE",
]);

export const ACTIVITY_ACTIONS = Object.freeze([
  "PROJECT_CREATED",
  "PROJECT_UPDATED",
  "PROJECT_MEMBER_ADDED",
  "PROJECT_MEMBER_REMOVED",
  "PROJECT_MEMBER_ROLES_CHANGED",
  "PROJECT_INVITATION_CREATED",
  "PROJECT_INVITATION_ACCEPTED",
  "PROJECT_INVITATION_REVOKED",
  "TASK_CREATED",
  "TASK_UPDATED",
  "TASK_ASSIGNED",
  "TASK_REASSIGNED",
  "TASK_STATUS_CHANGED",
  "TASK_MOVED_TO_SPRINT",
  "TASK_REMOVED_FROM_SPRINT",
  "TASK_MOVED_BETWEEN_SPRINTS",
  "SPRINT_CREATED",
  "SPRINT_STARTED",
  "SPRINT_COMPLETED",
  "SPRINT_CANCELLED",
  "MEETING_CREATED",
  "MEETING_UPDATED",
  "MEETING_COMPLETED",
  "MEETING_CANCELLED",
  "MEETING_UPDATE_SUBMITTED",
  "MEETING_UPDATE_EDITED",
]);

const metadataSchema = new mongoose.Schema(
  {
    entityKey: { type: String, maxlength: 80 },
    changedFields: [{ type: String, maxlength: 40 }],
    previousStatus: { type: String, maxlength: 40 },
    newStatus: { type: String, maxlength: 40 },
    relatedEntityId: { type: mongoose.Schema.Types.ObjectId },
  },
  { _id: false, strict: "throw" },
);

const activityLogSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    action: {
      type: String,
      enum: ACTIVITY_ACTIONS,
      required: true,
    },
    entityType: {
      type: String,
      enum: ACTIVITY_ENTITY_TYPES,
      required: true,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 500,
    },
    metadata: {
      type: metadataSchema,
      default: () => ({}),
    },
    eventKey: {
      type: String,
      required: true,
      select: false,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

activityLogSchema.index(
  { projectId: 1, createdAt: -1, _id: -1 },
  { name: "activities_by_project_newest" },
);
activityLogSchema.index(
  { workspaceId: 1, createdAt: -1, _id: -1 },
  { name: "activities_by_workspace_newest" },
);
activityLogSchema.index(
  { eventKey: 1 },
  { unique: true, name: "uniq_activity_event_key" },
);

const rejectMutation = function rejectActivityMutation() {
  throw new Error("Activity logs are append-only");
};

activityLogSchema.pre("save", function rejectActivityUpdates() {
  if (!this.isNew) {
    rejectMutation();
  }
});

for (const operation of [
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "replaceOne",
  "deleteOne",
  "deleteMany",
  "findOneAndDelete",
]) {
  activityLogSchema.pre(operation, rejectMutation);
}

const ActivityLog = mongoose.model("ActivityLog", activityLogSchema);

export default ActivityLog;
