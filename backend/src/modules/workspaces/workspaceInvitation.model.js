import mongoose from "mongoose";

const workspaceInvitationSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
    },
    invitedEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    tokenHash: {
      type: String,
      required: true,
      select: false,
    },
    initialWorkspaceRole: {
      type: String,
      enum: ["MEMBER"],
      default: "MEMBER",
      required: true,
    },
    status: {
      type: String,
      enum: ["PENDING", "ACCEPTED", "REVOKED", "EXPIRED"],
      default: "PENDING",
      required: true,
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    acceptedAt: {
      type: Date,
      default: null,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

workspaceInvitationSchema.index(
  { tokenHash: 1 },
  { unique: true, name: "uniq_workspace_invitation_token_hash" },
);
workspaceInvitationSchema.index(
  { workspaceId: 1, invitedEmail: 1 },
  {
    unique: true,
    name: "uniq_pending_workspace_invitation_email",
    partialFilterExpression: { status: "PENDING" },
  },
);
workspaceInvitationSchema.index(
  { workspaceId: 1, status: 1, createdAt: -1, _id: -1 },
  { name: "workspace_invitations_by_status" },
);

const WorkspaceInvitation = mongoose.model(
  "WorkspaceInvitation",
  workspaceInvitationSchema,
);

export default WorkspaceInvitation;
