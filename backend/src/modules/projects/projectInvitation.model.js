import mongoose from "mongoose";
import { PROJECT_ROLES } from "./projectMembership.model.js";

const projectInvitationSchema = new mongoose.Schema(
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
    roles: {
      type: [{ type: String, enum: PROJECT_ROLES }],
      required: true,
      validate: {
        validator: (roles) => roles.length > 0 && new Set(roles).size === roles.length,
        message: "An invitation must assign at least one unique project role",
      },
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

projectInvitationSchema.index(
  { tokenHash: 1 },
  { unique: true, name: "uniq_project_invitation_token_hash" },
);
projectInvitationSchema.index(
  { projectId: 1, invitedEmail: 1 },
  {
    unique: true,
    name: "uniq_pending_project_invitation_email",
    partialFilterExpression: { status: "PENDING" },
  },
);
projectInvitationSchema.index(
  { projectId: 1, status: 1, createdAt: -1, _id: -1 },
  { name: "project_invitations_by_status" },
);

const ProjectInvitation = mongoose.model(
  "ProjectInvitation",
  projectInvitationSchema,
);

export default ProjectInvitation;
