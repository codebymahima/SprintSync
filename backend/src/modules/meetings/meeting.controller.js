import {
  cancelMeeting,
  completeMeeting,
  createMeeting,
  createMyMeetingUpdate,
  getMeeting,
  getMyMeetingUpdate,
  listMeetingUpdates,
  listProjectMeetings,
  updateMeeting,
  updateMyMeetingUpdate,
} from "./meeting.service.js";

export const postMeeting = async (req, res) => {
  const data = await createMeeting(
    req.params.projectId,
    req.auth.userId,
    req.validatedMeetingBody,
  );
  res.status(201).json({ success: true, data });
};

export const getProjectMeetings = async (req, res) => {
  const data = await listProjectMeetings(
    req.params.projectId,
    req.auth.userId,
    req.meetingListQuery,
  );
  res.status(200).json({ success: true, data });
};

export const getMeetingDetails = async (req, res) => {
  const data = await getMeeting(req.params.meetingId, req.auth.userId);
  res.status(200).json({ success: true, data });
};

export const patchMeeting = async (req, res) => {
  const data = await updateMeeting(
    req.params.meetingId,
    req.auth.userId,
    req.validatedMeetingBody,
  );
  res.status(200).json({ success: true, data });
};

export const postCompleteMeeting = async (req, res) => {
  const data = await completeMeeting(req.params.meetingId, req.auth.userId);
  res.status(200).json({ success: true, data });
};

export const postCancelMeeting = async (req, res) => {
  const data = await cancelMeeting(req.params.meetingId, req.auth.userId);
  res.status(200).json({ success: true, data });
};

export const postMyMeetingUpdate = async (req, res) => {
  const data = await createMyMeetingUpdate(
    req.params.meetingId,
    req.auth.userId,
    req.validatedMeetingUpdateBody,
  );
  res.status(201).json({ success: true, data });
};

export const getMeetingUpdates = async (req, res) => {
  const data = await listMeetingUpdates(
    req.params.meetingId,
    req.auth.userId,
    req.meetingUpdateListQuery,
  );
  res.status(200).json({ success: true, data });
};

export const getMyMeetingUpdateDetails = async (req, res) => {
  const data = await getMyMeetingUpdate(req.params.meetingId, req.auth.userId);
  res.status(200).json({ success: true, data });
};

export const patchMyMeetingUpdate = async (req, res) => {
  const data = await updateMyMeetingUpdate(
    req.params.meetingId,
    req.auth.userId,
    req.validatedMeetingUpdateBody,
  );
  res.status(200).json({ success: true, data });
};
