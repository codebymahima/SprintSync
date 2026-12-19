import {
  acceptProjectInvitation,
  addProjectMember,
  createProject,
  createProjectInvitation,
  getProject,
  listProjectInvitations,
  listProjectMembers,
  listWorkspaceProjects,
  previewProjectInvitation,
  removeProjectMember,
  revokeProjectInvitation,
  updateProject,
  updateProjectMemberRoles,
} from "./project.service.js";

export const createWorkspaceProject = async (req, res) => {
  const data = await createProject(
    req.params.workspaceId,
    req.auth.userId,
    req.validatedProjectBody,
  );
  res.status(201).json({ success: true, data });
};

export const getWorkspaceProjects = async (req, res) => {
  const data = await listWorkspaceProjects(
    req.params.workspaceId,
    req.auth.userId,
    req.projectPagination,
  );
  res.status(200).json({ success: true, data });
};

export const getProjectDetails = async (req, res) => {
  const data = await getProject(req.params.projectId, req.auth.userId);
  res.status(200).json({ success: true, data });
};

export const patchProject = async (req, res) => {
  const data = await updateProject(
    req.params.projectId,
    req.auth.userId,
    req.validatedProjectBody,
  );
  res.status(200).json({ success: true, data });
};

export const getProjectMembers = async (req, res) => {
  const data = await listProjectMembers(
    req.params.projectId,
    req.auth.userId,
    req.projectPagination,
  );
  res.status(200).json({ success: true, data });
};

export const postProjectMember = async (req, res) => {
  const data = await addProjectMember(
    req.params.projectId,
    req.auth.userId,
    req.validatedProjectBody,
  );
  res.status(201).json({ success: true, data });
};

export const patchProjectMember = async (req, res) => {
  const data = await updateProjectMemberRoles(
    req.params.projectId,
    req.params.membershipId,
    req.auth.userId,
    req.validatedProjectBody,
  );
  res.status(200).json({ success: true, data });
};

export const deleteProjectMember = async (req, res) => {
  const data = await removeProjectMember(
    req.params.projectId,
    req.params.membershipId,
    req.auth.userId,
  );
  res.status(200).json({ success: true, data });
};

export const postProjectInvitation = async (req, res) => {
  const data = await createProjectInvitation(
    req.params.projectId,
    req.auth.userId,
    req.validatedProjectBody,
  );
  res.status(201).json({ success: true, data });
};

export const getProjectInvitations = async (req, res) => {
  const data = await listProjectInvitations(
    req.params.projectId,
    req.auth.userId,
    req.projectPagination,
  );
  res.status(200).json({ success: true, data });
};

export const postRevokeProjectInvitation = async (req, res) => {
  const data = await revokeProjectInvitation(
    req.params.projectId,
    req.params.invitationId,
    req.auth.userId,
  );
  res.status(200).json({ success: true, data });
};

export const postProjectInvitationPreview = async (req, res) => {
  const data = await previewProjectInvitation(
    req.projectInvitationToken,
    req.auth.userId,
  );
  res.status(200).json({ success: true, data });
};

export const postProjectInvitationAcceptance = async (req, res) => {
  const data = await acceptProjectInvitation(
    req.projectInvitationToken,
    req.auth.userId,
  );
  res.status(200).json({ success: true, data });
};
