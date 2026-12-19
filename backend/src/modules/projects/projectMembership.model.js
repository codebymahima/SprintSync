import mongoose from "mongoose";

export const PROJECT_ROLES = Object.freeze([
  "PROJECT_MANAGER",
  "SCRUM_MASTER",
  "PRODUCT_OWNER",
  "DEVELOPER",
  "TESTER",
]);

const projectMembershipSchema = new mongoose.Schema(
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
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    roles: {
      type: [{ type: String, enum: PROJECT_ROLES }],
      required: true,
      validate: {
        validator: (roles) => roles.length > 0 && new Set(roles).size === roles.length,
        message: "A project member must have at least one unique project role",
      },
    },
    membershipStatus: {
      type: String,
      enum: ["ACTIVE", "SUSPENDED", "REMOVED"],
      default: "ACTIVE",
      required: true,
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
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

projectMembershipSchema.index(
  { projectId: 1, userId: 1 },
  { unique: true, name: "uniq_project_membership" },
);
projectMembershipSchema.index(
  { workspaceId: 1, userId: 1, membershipStatus: 1 },
  { name: "project_memberships_by_workspace_user" },
);
projectMembershipSchema.index(
  { projectId: 1, membershipStatus: 1, joinedAt: 1, _id: 1 },
  { name: "project_members_directory" },
);

const ProjectMembership = mongoose.model(
  "ProjectMembership",
  projectMembershipSchema,
);

export default ProjectMembership;
