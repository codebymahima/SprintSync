import mongoose from "mongoose";

const meetingUpdateSchema = new mongoose.Schema(
  {
    meetingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Meeting",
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
    yesterday: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 5000,
    },
    today: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 5000,
    },
    blockers: {
      type: String,
      trim: true,
      maxlength: 5000,
      default: "",
    },
  },
  { timestamps: true },
);

meetingUpdateSchema.index(
  { meetingId: 1, userId: 1 },
  { unique: true, name: "uniq_meeting_update_per_user" },
);
meetingUpdateSchema.index(
  { projectId: 1, meetingId: 1, createdAt: 1, _id: 1 },
  { name: "meeting_updates_by_project_meeting" },
);

const MeetingUpdate = mongoose.model("MeetingUpdate", meetingUpdateSchema);

export default MeetingUpdate;
