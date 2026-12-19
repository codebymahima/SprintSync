import mongoose from "mongoose";

const TASK_KEY_PATTERN = /^[A-Z][A-Z0-9]{1,9}-[1-9]\d*$/;

export const TASK_TYPES = Object.freeze([
  "USER_STORY",
  "TASK",
  "BUG",
  "TECHNICAL_DEBT",
  "IMPROVEMENT",
]);
export const TASK_PRIORITIES = Object.freeze([
  "LOW",
  "MEDIUM",
  "HIGH",
  "CRITICAL",
]);
export const TASK_STATUSES = Object.freeze([
  "TODO",
  "IN_PROGRESS",
  "IN_REVIEW",
  "DONE",
]);
export const STORY_POINTS = Object.freeze([1, 2, 3, 5, 8, 13]);

const taskSchema = new mongoose.Schema(
  {
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
    },
    sprintId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Sprint",
      default: null,
    },
    taskKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 32,
      match: TASK_KEY_PATTERN,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 200,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 10000,
      default: "",
    },
    type: {
      type: String,
      enum: TASK_TYPES,
      default: "TASK",
      required: true,
    },
    priority: {
      type: String,
      enum: TASK_PRIORITIES,
      default: "MEDIUM",
      required: true,
    },
    status: {
      type: String,
      enum: TASK_STATUSES,
      default: "TODO",
      required: true,
    },
    storyPoints: {
      type: Number,
      enum: STORY_POINTS,
      default: null,
    },
    assigneeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reporterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    acceptanceCriteria: {
      type: String,
      trim: true,
      maxlength: 5000,
      default: "",
    },
    backlogOrder: {
      type: Number,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: "Backlog order must be a positive safe integer",
      },
      required: true,
    },
  },
  { timestamps: true },
);

taskSchema.index(
  { projectId: 1, taskKey: 1 },
  { unique: true, name: "uniq_task_key_per_project" },
);
taskSchema.index(
  { projectId: 1, sprintId: 1, backlogOrder: 1, _id: 1 },
  { name: "tasks_by_project_sprint_order" },
);
taskSchema.index(
  { projectId: 1, status: 1, backlogOrder: 1 },
  { name: "tasks_by_project_status_order" },
);
taskSchema.index(
  { projectId: 1, priority: 1, backlogOrder: 1 },
  { name: "tasks_by_project_priority_order" },
);
taskSchema.index(
  { projectId: 1, type: 1, backlogOrder: 1 },
  { name: "tasks_by_project_type_order" },
);
taskSchema.index(
  { projectId: 1, assigneeId: 1, backlogOrder: 1 },
  { name: "tasks_by_project_assignee_order" },
);

const Task = mongoose.model("Task", taskSchema);

export default Task;
