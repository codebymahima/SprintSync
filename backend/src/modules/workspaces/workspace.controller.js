import {
  createWorkspace as createWorkspaceService,
  getWorkspaceDetails,
  listWorkspaceMembers,
  listWorkspaces,
  updateWorkspace as updateWorkspaceService,
  updateWorkspaceMembership,
} from "./workspace.service.js";

export const createWorkspace = async (req, res) => {
  const result = await createWorkspaceService(
    req.auth.userId,
    req.validatedBody,
  );
  res.status(201).json({ success: true, data: result });
};

export const getWorkspaces = async (req, res) => {
  const workspaces = await listWorkspaces(req.auth.userId);
  res.status(200).json({ success: true, data: { workspaces } });
};

export const getWorkspace = (req, res) => {
  res.status(200).json({
    success: true,
    data: getWorkspaceDetails(req.workspace, req.workspaceMembership),
  });
};

export const updateWorkspace = async (req, res) => {
  const workspace = await updateWorkspaceService(
    req.workspace._id,
    req.auth.userId,
    req.validatedBody,
  );
  res.status(200).json({ success: true, data: { workspace } });
};

export const getWorkspaceMembers = async (req, res) => {
  const result = await listWorkspaceMembers(
    req.workspace._id,
    req.pagination,
  );
  res.status(200).json({ success: true, data: result });
};

export const patchWorkspaceMembership = async (req, res) => {
  const membership = await updateWorkspaceMembership(
    req.workspace._id,
    req.params.membershipId,
    req.auth.userId,
    req.validatedBody,
  );
  res.status(200).json({ success: true, data: { membership } });
};
