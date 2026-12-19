import AppError from "../auth/appError.js";
import {
  normalizeEmployeeId,
  parseMemberPagination,
} from "./workspace.validation.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVITATION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{40,64}$/;
const JOIN_CODE_PATTERN = /^[A-Z0-9]{12,64}$/;

const requireObject = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError(400, "A JSON object is required");
  }
  return value;
};

export const normalizeInvitationEmail = (value) => {
  if (typeof value !== "string") {
    throw new AppError(400, "A valid invitation email is required");
  }
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new AppError(400, "A valid invitation email is required");
  }
  return email;
};

export const parseCreateInvitation = (body) => ({
  invitedEmail: normalizeInvitationEmail(requireObject(body).invitedEmail),
});

export const parseInvitationToken = (token) => {
  if (typeof token !== "string" || !INVITATION_TOKEN_PATTERN.test(token)) {
    throw new AppError(400, "Invitation link is invalid or expired");
  }
  return token;
};

export const normalizeJoinCode = (value) => {
  if (typeof value !== "string") {
    throw new AppError(400, "A valid join code is required");
  }
  const code = value.replace(/[\s-]/g, "").toUpperCase();
  if (!JOIN_CODE_PATTERN.test(code)) {
    throw new AppError(404, "Join code is invalid or unavailable");
  }
  return code;
};

export const parseJoinCodeAction = (body) => {
  const { action } = requireObject(body);
  if (!["ENABLE", "DISABLE", "REGENERATE"].includes(action)) {
    throw new AppError(
      400,
      "Join-code action must be ENABLE, DISABLE or REGENERATE",
    );
  }
  return { action };
};

export const parseJoinCodeInput = (body) => ({
  joinCode: normalizeJoinCode(requireObject(body).joinCode),
});

export const parseJoinRequestInput = (body) => {
  const input = requireObject(body);
  const employeeId = normalizeEmployeeId(input.employeeId);
  return {
    joinCode: normalizeJoinCode(input.joinCode),
    employeeId,
  };
};

export const parseJoinRequestReview = (body) => {
  const input = requireObject(body);
  if (!["APPROVE", "REJECT"].includes(input.action)) {
    throw new AppError(400, "Action must be APPROVE or REJECT");
  }
  if (input.action !== "REJECT" && input.rejectionReason !== undefined) {
    throw new AppError(400, "A rejection reason is only valid when rejecting");
  }
  const rejectionReason = input.rejectionReason ?? null;
  if (
    rejectionReason !== null &&
    (typeof rejectionReason !== "string" || rejectionReason.trim().length > 500)
  ) {
    throw new AppError(400, "Rejection reason must be at most 500 characters");
  }
  return {
    action: input.action,
    rejectionReason: rejectionReason?.trim() || null,
  };
};

const parseOnboardingListQuery = (query, allowedStatuses) => {
  const { page, limit } = parseMemberPagination(query);
  const status = query.status?.toUpperCase();
  if (
    status !== undefined &&
    !allowedStatuses.includes(status)
  ) {
    throw new AppError(400, "Status filter is invalid");
  }
  return { page, limit, status };
};

export const parseInvitationListQuery = (query) =>
  parseOnboardingListQuery(query, [
    "PENDING",
    "ACCEPTED",
    "REVOKED",
    "EXPIRED",
  ]);

export const parseJoinRequestListQuery = (query) =>
  parseOnboardingListQuery(query, [
    "PENDING",
    "APPROVED",
    "REJECTED",
    "CANCELLED",
  ]);
