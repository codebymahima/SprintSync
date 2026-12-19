import AppError from "../auth/appError.js";
import {
  isValidObjectIdParam,
  parseMemberPagination,
} from "./workspace.validation.js";
import {
  parseCreateInvitation,
  parseInvitationToken,
  parseInvitationListQuery,
  parseJoinCodeAction,
  parseJoinCodeInput,
  parseJoinRequestInput,
  parseJoinRequestListQuery,
  parseJoinRequestReview,
} from "./workspaceOnboarding.validation.js";

const validateId = (value, label) => {
  if (!isValidObjectIdParam(value)) {
    throw new AppError(400, `${label} is invalid`);
  }
};

export const validateInvitationId = (req, res, next) => {
  validateId(req.params.invitationId, "Invitation ID");
  next();
};

export const validateJoinRequestId = (req, res, next) => {
  validateId(req.params.requestId, "Join request ID");
  next();
};

export const validateInvitationToken = (req, res, next) => {
  req.invitationToken = parseInvitationToken(req.params.token);
  next();
};

export const validateInvitationBody = (req, res, next) => {
  req.validatedOnboardingBody = parseCreateInvitation(req.body);
  next();
};

export const validateJoinCodeActionBody = (req, res, next) => {
  req.validatedOnboardingBody = parseJoinCodeAction(req.body);
  next();
};

export const validateJoinCodeBody = (req, res, next) => {
  req.validatedOnboardingBody = parseJoinCodeInput(req.body);
  next();
};

export const validateJoinRequestBody = (req, res, next) => {
  req.validatedOnboardingBody = parseJoinRequestInput(req.body);
  next();
};

export const validateJoinRequestReviewBody = (req, res, next) => {
  req.validatedOnboardingBody = parseJoinRequestReview(req.body);
  next();
};

export const validateInvitationListQuery = (req, res, next) => {
  req.onboardingPagination = parseInvitationListQuery(req.query);
  next();
};

export const validateJoinRequestListQuery = (req, res, next) => {
  req.onboardingPagination = parseJoinRequestListQuery(req.query);
  next();
};

export const validateMemberListPagination = (req, res, next) => {
  req.onboardingPagination = parseMemberPagination(req.query);
  next();
};
