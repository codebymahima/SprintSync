import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import authenticate from "../auth/auth.middleware.js";
import {
  acceptInvitation,
  getMyJoinRequests,
  previewInvitation,
  submitJoinRequest,
  validateJoinCode,
} from "./workspaceOnboarding.controller.js";
import {
  validateInvitationToken,
  validateJoinCodeBody,
  validateJoinRequestBody,
} from "./workspaceOnboarding.middleware.js";

const router = Router();

const createJoinCodeLimiter = (limit) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: "Too many join-code attempts; try again later",
    },
  });
const joinCodeValidationLimiter = createJoinCodeLimiter(10);
const joinRequestSubmissionLimiter = createJoinCodeLimiter(30);

router.post(
  "/invitations/workspace/:token/preview",
  authenticate,
  validateInvitationToken,
  previewInvitation,
);
router.post(
  "/invitations/workspace/:token/accept",
  authenticate,
  validateInvitationToken,
  acceptInvitation,
);

router.use(authenticate);
router.get("/workspace-join/requests/mine", getMyJoinRequests);
router.post(
  "/workspace-join/validate-code",
  joinCodeValidationLimiter,
  validateJoinCodeBody,
  validateJoinCode,
);
router.post(
  "/workspace-join/requests",
  joinRequestSubmissionLimiter,
  validateJoinRequestBody,
  submitJoinRequest,
);

export default router;
