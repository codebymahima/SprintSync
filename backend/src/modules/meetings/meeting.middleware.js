import AppError from "../auth/appError.js";
import {
  isValidObjectIdParam,
  parseMemberPagination,
} from "../workspaces/workspace.validation.js";
import {
  parseCreateMeeting,
  parseCreateMeetingUpdate,
  parseMeetingListQuery,
  parseMeetingUpdate,
  parseMeetingUpdateEdit,
} from "./meeting.validation.js";

const validateId = (value, label) => {
  if (!isValidObjectIdParam(value)) {
    throw new AppError(400, `${label} is invalid`);
  }
};

export const validateProjectId = (req, res, next) => {
  validateId(req.params.projectId, "Project ID");
  next();
};

export const validateMeetingId = (req, res, next) => {
  validateId(req.params.meetingId, "Meeting ID");
  next();
};

export const validateCreateMeeting = (req, res, next) => {
  req.validatedMeetingBody = parseCreateMeeting(req.body);
  next();
};

export const validateMeetingUpdate = (req, res, next) => {
  req.validatedMeetingBody = parseMeetingUpdate(req.body);
  next();
};

export const validateMeetingListQuery = (req, res, next) => {
  req.meetingListQuery = parseMeetingListQuery(req.query);
  next();
};

export const validateMeetingUpdateListQuery = (req, res, next) => {
  req.meetingUpdateListQuery = parseMemberPagination(req.query);
  next();
};

export const validateCreateMeetingUpdate = (req, res, next) => {
  req.validatedMeetingUpdateBody = parseCreateMeetingUpdate(req.body);
  next();
};

export const validateMeetingUpdateEdit = (req, res, next) => {
  req.validatedMeetingUpdateBody = parseMeetingUpdateEdit(req.body);
  next();
};
