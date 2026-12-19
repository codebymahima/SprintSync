import mongoose from "mongoose";

const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9]{1,9}$/;

const projectSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    key: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 2,
      maxlength: 10,
      match: PROJECT_KEY_PATTERN,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },
    status: {
      type: String,
      enum: ["ACTIVE", "ARCHIVED"],
      default: "ACTIVE",
      required: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    nextTaskNumber: {
      type: Number,
      min: 1,
      default: 1,
      required: true,
    },
  },
  { timestamps: true },
);

projectSchema.index(
  { workspaceId: 1, key: 1 },
  { unique: true, name: "uniq_project_key_per_workspace" },
);
projectSchema.index(
  { workspaceId: 1, status: 1, createdAt: -1, _id: -1 },
  { name: "projects_by_workspace_status" },
);

const Project = mongoose.model("Project", projectSchema);

export default Project;
