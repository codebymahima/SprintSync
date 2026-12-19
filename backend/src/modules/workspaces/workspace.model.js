import mongoose from "mongoose";

const workspaceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    slug: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      maxlength: 100,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    status: {
      type: String,
      enum: ["ACTIVE", "RESTRICTED", "ARCHIVED"],
      default: "ACTIVE",
      required: true,
    },
    employeeIdRequired: {
      type: Boolean,
      default: false,
      required: true,
    },
    joinCodeEnabled: {
      type: Boolean,
      default: false,
      required: true,
    },
    joinCodeHash: {
      type: String,
      default: null,
      select: false,
    },
  },
  { timestamps: true },
);

workspaceSchema.index({ slug: 1 }, { unique: true, name: "uniq_workspace_slug" });
workspaceSchema.index(
  { joinCodeHash: 1 },
  {
    unique: true,
    partialFilterExpression: { joinCodeHash: { $type: "string" } },
    name: "uniq_workspace_join_code_hash",
  },
);

const Workspace = mongoose.model("Workspace", workspaceSchema);

export default Workspace;
