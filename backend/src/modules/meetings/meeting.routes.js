import { Router } from "express";
import authenticate from "../auth/auth.middleware.js";
import {
  getMeetingDetails,
  getMeetingUpdates,
  getMyMeetingUpdateDetails,
  getProjectMeetings,
  patchMeeting,
  patchMyMeetingUpdate,
  postCancelMeeting,
  postCompleteMeeting,
  postMeeting,
  postMyMeetingUpdate,
} from "./meeting.controller.js";
import {
  validateCreateMeeting,
  validateCreateMeetingUpdate,
  validateMeetingId,
  validateMeetingListQuery,
  validateMeetingUpdate,
  validateMeetingUpdateEdit,
  validateMeetingUpdateListQuery,
  validateProjectId,
} from "./meeting.middleware.js";

const router = Router();

router.use(authenticate);
router.post(
  "/projects/:projectId/meetings",
  validateProjectId,
  validateCreateMeeting,
  postMeeting,
);
router.get(
  "/projects/:projectId/meetings",
  validateProjectId,
  validateMeetingListQuery,
  getProjectMeetings,
);
router.get(
  "/meetings/:meetingId/updates",
  validateMeetingId,
  validateMeetingUpdateListQuery,
  getMeetingUpdates,
);
router.post(
  "/meetings/:meetingId/updates",
  validateMeetingId,
  validateCreateMeetingUpdate,
  postMyMeetingUpdate,
);
router.get(
  "/meetings/:meetingId/my-update",
  validateMeetingId,
  getMyMeetingUpdateDetails,
);
router.patch(
  "/meetings/:meetingId/my-update",
  validateMeetingId,
  validateMeetingUpdateEdit,
  patchMyMeetingUpdate,
);
router.post(
  "/meetings/:meetingId/complete",
  validateMeetingId,
  postCompleteMeeting,
);
router.post(
  "/meetings/:meetingId/cancel",
  validateMeetingId,
  postCancelMeeting,
);
router.get("/meetings/:meetingId", validateMeetingId, getMeetingDetails);
router.patch(
  "/meetings/:meetingId",
  validateMeetingId,
  validateMeetingUpdate,
  patchMeeting,
);

export default router;
