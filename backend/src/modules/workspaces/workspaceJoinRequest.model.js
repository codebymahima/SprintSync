import mongoose from "mongoose";

const workspaceJoinRequestSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    employeeId: {
      type: String,
      default: null,
      maxlength: 64,
      set(value) {
        return value == null ? null : value.trim().toUpperCase();
      },
    },
    status: {
      type: String,
      enum: ["PENDING", "APPROVED", "REJECTED", "CANCELLED"],
      default: "PENDING",
      required: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
  },
  { timestamps: true },
);

workspaceJoinRequestSchema.index(
  { workspaceId: 1, userId: 1 },
  {
    unique: true,
    name: "uniq_pending_workspace_join_request",
    partialFilterExpression: { status: "PENDING" },
  },
);
workspaceJoinRequestSchema.index(
  { workspaceId: 1, employeeId: 1 },
  {
    unique: true,
    name: "uniq_pending_workspace_join_employee_id",
    partialFilterExpression: {
      status: "PENDING",
      employeeId: { $type: "string" },
    },
  },
);
workspaceJoinRequestSchema.index(
  { workspaceId: 1, status: 1, createdAt: -1, _id: -1 },
  { name: "workspace_join_requests_by_status" },
);
workspaceJoinRequestSchema.index(
  { userId: 1, status: 1, createdAt: -1 },
  { name: "workspace_join_requests_by_user_status" },
);

const WorkspaceJoinRequest = mongoose.model(
  "WorkspaceJoinRequest",
  workspaceJoinRequestSchema,
);

export default WorkspaceJoinRequest;
