import {
  acceptWorkspaceInvitation,
  createWorkspaceInvitation,
  listMyWorkspaceJoinRequests,
  listWorkspaceInvitations,
  listWorkspaceJoinRequests,
  manageWorkspaceJoinCode,
  previewWorkspaceInvitation,
  revokeWorkspaceInvitation,
  reviewWorkspaceJoinRequest,
  submitWorkspaceJoinRequest,
  validateWorkspaceJoinCode,
} from "./workspaceOnboarding.service.js";

export const createInvitation = async (req, res) => {
  const data = await createWorkspaceInvitation(
    req.workspace._id,
    req.auth.userId,
    req.validatedOnboardingBody.invitedEmail,
  );
  res.status(201).json({ success: true, data });
};

export const getInvitations = async (req, res) => {
  const data = await listWorkspaceInvitations(
    req.workspace._id,
    req.onboardingPagination,
  );
  res.status(200).json({ success: true, data });
};

export const revokeInvitation = async (req, res) => {
  const invitation = await revokeWorkspaceInvitation(
    req.workspace._id,
    req.params.invitationId,
    req.auth.userId,
  );
  res.status(200).json({ success: true, data: { invitation } });
};

export const acceptInvitation = async (req, res) => {
  const data = await acceptWorkspaceInvitation(
    req.invitationToken,
    req.auth.userId,
    req.body?.employeeId,
  );
  res.status(200).json({ success: true, data });
};

export const previewInvitation = async (req, res) => {
  const data = await previewWorkspaceInvitation(
    req.invitationToken,
    req.auth.userId,
  );
  res.status(200).json({ success: true, data });
};

export const updateJoinCode = async (req, res) => {
  const joinCode = await manageWorkspaceJoinCode(
    req.workspace._id,
    req.auth.userId,
    req.validatedOnboardingBody.action,
  );
  res.status(200).json({ success: true, data: joinCode });
};

export const validateJoinCode = async (req, res) => {
  const data = await validateWorkspaceJoinCode(
    req.validatedOnboardingBody.joinCode,
  );
  res.status(200).json({ success: true, data });
};

export const submitJoinRequest = async (req, res) => {
  const data = await submitWorkspaceJoinRequest(
    req.auth.userId,
    req.validatedOnboardingBody,
  );
  res.status(201).json({ success: true, data });
};

export const getMyJoinRequests = async (req, res) => {
  const requests = await listMyWorkspaceJoinRequests(req.auth.userId);
  res.status(200).json({ success: true, data: { requests } });
};

export const getJoinRequests = async (req, res) => {
  const data = await listWorkspaceJoinRequests(
    req.workspace._id,
    req.onboardingPagination,
  );
  res.status(200).json({ success: true, data });
};

export const reviewJoinRequest = async (req, res) => {
  const data = await reviewWorkspaceJoinRequest(
    req.workspace._id,
    req.params.requestId,
    req.auth.userId,
    req.validatedOnboardingBody,
  );
  res.status(200).json({ success: true, data });
};

export const cancelJoinRequest = async (req, res) => {
  const data = await reviewWorkspaceJoinRequest(
    req.workspace._id,
    req.params.requestId,
    req.auth.userId,
    { action: "CANCEL", rejectionReason: null },
  );
  res.status(200).json({ success: true, data });
};
