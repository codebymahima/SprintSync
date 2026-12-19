import mongoose from "mongoose";

const workspaceMembershipSchema = new mongoose.Schema(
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
    workspaceRole: {
      type: String,
      enum: ["OWNER", "ADMIN", "MEMBER"],
      required: true,
    },
    membershipStatus: {
      type: String,
      enum: ["ACTIVE", "SUSPENDED", "REMOVED"],
      default: "ACTIVE",
      required: true,
    },
    joinedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    removedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

workspaceMembershipSchema.index(
  { workspaceId: 1, userId: 1 },
  { unique: true, name: "uniq_workspace_membership" },
);
workspaceMembershipSchema.index(
  { workspaceId: 1, employeeId: 1 },
  {
    unique: true,
    name: "uniq_workspace_employee_id",
    partialFilterExpression: { employeeId: { $type: "string" } },
  },
);
workspaceMembershipSchema.index(
  { userId: 1, membershipStatus: 1 },
  { name: "workspace_memberships_by_user_status" },
);
workspaceMembershipSchema.index(
  { workspaceId: 1, joinedAt: 1, _id: 1 },
  { name: "workspace_members_directory" },
);
workspaceMembershipSchema.index(
  { workspaceId: 1, membershipStatus: 1, workspaceRole: 1 },
  { name: "workspace_active_admin_count" },
);

const WorkspaceMembership = mongoose.model(
  "WorkspaceMembership",
  workspaceMembershipSchema,
);

export default WorkspaceMembership;
