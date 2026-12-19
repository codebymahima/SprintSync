import mongoose from "mongoose";

export const MEETING_STATUSES = Object.freeze([
  "SCHEDULED",
  "COMPLETED",
  "CANCELLED",
]);

const meetingSchema = new mongoose.Schema(
  {
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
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
      maxlength: 5000,
      default: "",
    },
    scheduledAt: {
      type: Date,
      required: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    status: {
      type: String,
      enum: MEETING_STATUSES,
      default: "SCHEDULED",
      required: true,
    },
  },
  { timestamps: true },
);

meetingSchema.index(
  { projectId: 1, scheduledAt: -1, _id: -1 },
  { name: "meetings_by_project_schedule" },
);
meetingSchema.index(
  { projectId: 1, status: 1, scheduledAt: -1 },
  { name: "meetings_by_project_status_schedule" },
);

const Meeting = mongoose.model("Meeting", meetingSchema);

export default Meeting;
