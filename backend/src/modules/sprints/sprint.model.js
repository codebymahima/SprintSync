import mongoose from "mongoose";

export const SPRINT_STATUSES = Object.freeze([
  "PLANNED",
  "ACTIVE",
  "COMPLETED",
  "CANCELLED",
]);

const sprintSchema = new mongoose.Schema(
  {
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    goal: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },
    startDate: {
      type: Date,
      required: true,
    },
    endDate: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: SPRINT_STATUSES,
      default: "PLANNED",
      required: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    startedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

sprintSchema.pre("validate", function validateSprintDates() {
  if (
    this.startDate instanceof Date &&
    this.endDate instanceof Date &&
    this.endDate <= this.startDate
  ) {
    this.invalidate("endDate", "Sprint end date must be later than its start date");
  }
});

sprintSchema.index(
  { projectId: 1, status: 1, startDate: 1, _id: 1 },
  { name: "sprints_by_project_status_start" },
);
sprintSchema.index(
  { projectId: 1 },
  {
    unique: true,
    name: "uniq_active_sprint_per_project",
    partialFilterExpression: { status: "ACTIVE" },
  },
);

const Sprint = mongoose.model("Sprint", sprintSchema);

export default Sprint;
