import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/useAuth.js";
import { getWorkspaceMembers, getWorkspaces } from "../workspaces/workspaceApi.js";
import TaskBacklog from "../tasks/TaskBacklog.jsx";
import TaskBoard from "../tasks/TaskBoard.jsx";
import SprintManagement from "../sprints/SprintManagement.jsx";
import MeetingManagement from "../meetings/MeetingManagement.jsx";
import ActivityFeed from "../activity/ActivityFeed.jsx";
import AppShell from "../components/AppShell.jsx";
import ProjectOverview from "./ProjectOverview.jsx";
import {
  addProjectMember,
  createProjectInvitation,
  getProject,
  getProjectInvitations,
  getProjectMembers,
  removeProjectMember,
  revokeProjectInvitation,
  updateProject,
  updateProjectMember,
} from "./projectApi.js";

const PROJECT_ROLES = [
  "PROJECT_MANAGER",
  "SCRUM_MASTER",
  "PRODUCT_OWNER",
  "DEVELOPER",
  "TESTER",
];

const formatDate = (value) =>
  value
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
        new Date(value),
      )
    : "—";

const roleLabel = (role) => role.replaceAll("_", " ");

function RoleChoices({ selectedRoles, onChange, label }) {
  return (
    <fieldset className="project-role-choices">
      <legend>{label}</legend>
      <div>
        {PROJECT_ROLES.map((role) => (
          <label className="project-role-choice" key={role}>
            <input
              checked={selectedRoles.includes(role)}
              onChange={() => onChange(role)}
              type="checkbox"
            />
            {roleLabel(role)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ProjectPage() {
  const { accessToken, logout, user } = useAuth();
  const { projectId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [workspaces, setWorkspaces] = useState([]);
  const requestedTab = searchParams.get("tab");
  const projectTabs = ["overview", "backlog", "board", "sprints", "meetings", "members", "activity"];
  const activeTab = projectTabs.includes(requestedTab) ? requestedTab : "overview";
  const selectTab = (tab) => setSearchParams(tab === "overview" ? {} : { tab });
  const [project, setProject] = useState(null);
  const [loadedProjectId, setLoadedProjectId] = useState(null);
  const [membership, setMembership] = useState(null);
  const [permissions, setPermissions] = useState({});
  const [members, setMembers] = useState([]);
  const [workspaceMembers, setWorkspaceMembers] = useState([]);
  const [memberPagination, setMemberPagination] = useState(null);
  const [invitations, setInvitations] = useState([]);
  const [invitationPagination, setInvitationPagination] = useState(null);
  const [memberPage, setMemberPage] = useState(1);
  const [invitationPage, setInvitationPage] = useState(1);
  const [projectForm, setProjectForm] = useState({
    name: "",
    key: "",
    description: "",
  });
  const [roleDrafts, setRoleDrafts] = useState({});
  const [addUserId, setAddUserId] = useState("");
  const [addRoles, setAddRoles] = useState(["DEVELOPER"]);
  const [invitedEmail, setInvitedEmail] = useState("");
  const [invitedRoles, setInvitedRoles] = useState(["DEVELOPER"]);
  const [invitationLink, setInvitationLink] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    getWorkspaces(accessToken)
      .then((data) => {
        if (active) {
          setWorkspaces(data.workspaces);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.message);
        }
      });
    return () => {
      active = false;
    };
  }, [accessToken]);

  const loadWorkspaceMembers = useCallback(async (workspaceId) => {
    const firstPage = await getWorkspaceMembers(
      accessToken,
      workspaceId,
      1,
      100,
    );
    if (firstPage.pagination.totalPages <= 1) {
      return firstPage.members;
    }
    const remaining = await Promise.all(
      Array.from(
        { length: firstPage.pagination.totalPages - 1 },
        (_, index) =>
          getWorkspaceMembers(accessToken, workspaceId, index + 2, 100),
      ),
    );
    return [
      ...firstPage.members,
      ...remaining.flatMap((page) => page.members),
    ];
  }, [accessToken]);

  const fetchProjectData = useCallback(async () => {
    const details = await getProject(accessToken, projectId);
    const [memberData, invitationData, workspaceMemberData] = await Promise.all([
      getProjectMembers(accessToken, projectId, memberPage),
      details.permissions.canInvite
        ? getProjectInvitations(accessToken, projectId, invitationPage)
        : Promise.resolve({ invitations: [], pagination: null }),
      details.permissions.canManageMembers
        ? loadWorkspaceMembers(details.project.workspaceId)
        : Promise.resolve([]),
    ]);
    return {
      details,
      memberData,
      invitationData,
      workspaceMemberData,
    };
  }, [accessToken, invitationPage, loadWorkspaceMembers, memberPage, projectId]);

  const applyProjectData = useCallback(
    ({ details, memberData, invitationData, workspaceMemberData }) => {
      setProject(details.project);
      setMembership(details.membership);
      setPermissions(details.permissions);
      setMembers(memberData.members);
      setMemberPagination(memberData.pagination);
      setInvitations(invitationData.invitations);
      setInvitationPagination(invitationData.pagination);
      setWorkspaceMembers(workspaceMemberData);
      setProjectForm({
        name: details.project.name,
        key: details.project.key,
        description: details.project.description,
      });
      setRoleDrafts(
        Object.fromEntries(
          memberData.members.map((member) => [member.id, member.roles]),
        ),
      );
    },
    [],
  );

  useEffect(() => {
    let active = true;
    fetchProjectData()
      .then((data) => {
        if (active) {
          applyProjectData(data);
          setError("");
          setLoadedProjectId(projectId);
        }
      })
      .catch((requestError) => {
        if (active) {
          setProject(null);
          setError(requestError.message);
          setLoadedProjectId(projectId);
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [applyProjectData, fetchProjectData, projectId]);

  const refresh = async () => {
    const data = await fetchProjectData();
    applyProjectData(data);
  };

  const handleLogout = async () => {
    try {
      await logout();
      navigate("/", { replace: true });
    } catch (logoutError) {
      setError(logoutError.message);
    }
  };

  const handleProjectUpdate = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setIsSaving(true);
    try {
      await updateProject(accessToken, projectId, projectForm);
      await refresh();
      setNotice("Project details saved.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleArchive = async () => {
    if (!window.confirm("Archive this project? Project changes will be disabled.")) {
      return;
    }
    setError("");
    setIsSaving(true);
    try {
      await updateProject(accessToken, projectId, { status: "ARCHIVED" });
      await refresh();
      setNotice("Project archived.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddMember = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setIsSaving(true);
    try {
      await addProjectMember(accessToken, projectId, {
        userId: addUserId,
        roles: addRoles,
      });
      setAddUserId("");
      await refresh();
      setNotice("Project member added.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRoleToggle = (memberId, role) => {
    setRoleDrafts((drafts) => {
      const current = drafts[memberId] ?? [];
      const next = current.includes(role)
        ? current.filter((value) => value !== role)
        : [...current, role];
      return { ...drafts, [memberId]: next };
    });
  };

  const handleSaveRoles = async (member) => {
    const nextRoles = roleDrafts[member.id] ?? member.roles;
    const addRoles = nextRoles.filter((role) => !member.roles.includes(role));
    const removeRoles = member.roles.filter((role) => !nextRoles.includes(role));
    setError("");
    setNotice("");
    setIsSaving(true);
    try {
      await updateProjectMember(accessToken, projectId, member.id, {
        addRoles,
        removeRoles,
      });
      await refresh();
      setNotice(`Roles updated for ${member.user.name}.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveMember = async (member) => {
    if (!window.confirm(`Remove ${member.user.name} from this project?`)) {
      return;
    }
    setError("");
    setNotice("");
    setIsSaving(true);
    try {
      await removeProjectMember(accessToken, projectId, member.id);
      await refresh();
      setNotice(`${member.user.name} was removed from the project.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCreateInvitation = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setInvitationLink("");
    setIsSaving(true);
    try {
      const data = await createProjectInvitation(accessToken, projectId, {
        invitedEmail,
        roles: invitedRoles,
      });
      setInvitationLink(
        `${window.location.origin}/project-invitations/accept/${encodeURIComponent(data.invitationToken)}`,
      );
      setInvitedEmail("");
      await refresh();
      setNotice("Invitation created. Share the link manually; no email is sent.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRevokeInvitation = async (invitation) => {
    if (!window.confirm(`Revoke the invitation for ${invitation.invitedEmail}?`)) {
      return;
    }
    setError("");
    setIsSaving(true);
    try {
      await revokeProjectInvitation(accessToken, projectId, invitation.id);
      await refresh();
      setNotice("Project invitation revoked.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(invitationLink);
      setNotice("Invitation link copied.");
    } catch {
      setError("Clipboard access failed. Select and copy the link manually.");
    }
  };

  const handleAddRoleToggle = (role) => {
    setAddRoles((roles) =>
      roles.includes(role)
        ? roles.filter((value) => value !== role)
        : [...roles, role],
    );
  };

  const handleInviteRoleToggle = (role) => {
    setInvitedRoles((roles) =>
      roles.includes(role)
        ? roles.filter((value) => value !== role)
        : [...roles, role],
    );
  };

  const activeWorkspaceMembers = workspaceMembers.filter(
    (workspaceMember) => workspaceMember.membershipStatus === "ACTIVE",
  );
  const addableWorkspaceMembers = activeWorkspaceMembers.filter((workspaceMember) => {
    const existing = members.find(
      (member) => member.user.id === workspaceMember.user.id,
    );
    return !existing || existing.membershipStatus === "REMOVED";
  });

  if (isLoading || loadedProjectId !== projectId) {
    return <main className="loading-screen">Loading project…</main>;
  }

  if (!project) {
    return (
      <main className="dashboard-shell">
        <div className="workspace-error">
          <p className="form-error" role="alert">
            {error || "You do not have access to this project."}
          </p>
          <Link className="button button-quiet" to="/app">
            Back to workspaces
          </Link>
        </div>
      </main>
    );
  }

  return (
    <AppShell
      accessToken={accessToken}
      navItems={[
        { label: "Overview", icon: "overview", active: activeTab === "overview", onClick: () => selectTab("overview") },
        { label: "Backlog", icon: "projects", active: activeTab === "backlog", onClick: () => selectTab("backlog") },
        { label: "Scrum board", icon: "board", active: activeTab === "board", onClick: () => selectTab("board") },
        { label: "Sprints", icon: "sprints", active: activeTab === "sprints", onClick: () => selectTab("sprints") },
        { label: "Meetings", icon: "meetings", active: activeTab === "meetings", onClick: () => selectTab("meetings") },
        { label: "Members", icon: "members", active: activeTab === "members", onClick: () => selectTab("members") },
        { label: "Activity", icon: "activity", active: activeTab === "activity", onClick: () => selectTab("activity") },
      ]}
      onLogout={handleLogout}
      user={user}
      workspaceId={project.workspaceId}
      workspaces={workspaces}
    >
      <main className="dashboard-content workspace-content project-content">
        <Link className="workspace-back-link" to={`/app/workspaces/${project.workspaceId}`}>
          ← Workspace
        </Link>
        {notice && <p className="form-success" role="status">{notice}</p>}
        {error && <p className="form-error workspace-alert" role="alert">{error}</p>}
        <div className="workspace-heading project-heading">
          <div>
            <p className="eyebrow">{project.key} · PROJECT</p>
            <h1>{project.name}</h1>
            <p className="dashboard-lead">
              {project.description || "No project description provided."}
            </p>
            <div className="project-role-badges">
              {membership.roles.map((role) => (
                <span key={role}>{roleLabel(role)}</span>
              ))}
            </div>
          </div>
          <span className={`workspace-status status-${project.status.toLowerCase()}`}>
            {project.status}
          </span>
        </div>

        {activeTab === "overview" && (
          <ProjectOverview
            accessToken={accessToken}
            memberCount={memberPagination?.total}
            onNavigate={selectTab}
            project={project}
            projectId={projectId}
          />
        )}

        {activeTab === "backlog" && (
          <TaskBacklog
            accessToken={accessToken}
            key={projectId}
            permissions={permissions}
            projectId={projectId}
            readOnly={project.status !== "ACTIVE"}
          />
        )}
        {activeTab === "board" && (
          <TaskBoard
            accessToken={accessToken}
            key={`board-${projectId}`}
            permissions={permissions}
            projectId={projectId}
            readOnly={project.status !== "ACTIVE"}
          />
        )}
        {activeTab === "sprints" && (
          <SprintManagement
            accessToken={accessToken}
            key={`sprints-${projectId}`}
            permissions={permissions}
            projectId={projectId}
            readOnly={project.status !== "ACTIVE"}
          />
        )}
        {activeTab === "meetings" && (
          <MeetingManagement
            accessToken={accessToken}
            key={`meetings-${projectId}`}
            permissions={permissions}
            projectId={projectId}
            readOnly={project.status !== "ACTIVE"}
          />
        )}
        {activeTab === "activity" && (
          <ActivityFeed
            accessToken={accessToken}
            key={`activity-${projectId}`}
            projectId={projectId}
          />
        )}

        {activeTab === "members" && permissions.canUpdate && project.status === "ACTIVE" && (
          <section className="workspace-panel" aria-labelledby="project-settings-heading">
            <div className="workspace-panel-heading">
              <div>
                <p className="eyebrow">PROJECT MANAGEMENT</p>
                <h2 id="project-settings-heading">Project settings</h2>
              </div>
            </div>
            <form className="workspace-form project-settings-form" onSubmit={handleProjectUpdate}>
              <label>
                Project name
                <input
                  maxLength={100}
                  onChange={(event) =>
                    setProjectForm({ ...projectForm, name: event.target.value })
                  }
                  required
                  value={projectForm.name}
                />
              </label>
              <label>
                Project key
                <input
                  maxLength={10}
                  minLength={2}
                  onChange={(event) =>
                    setProjectForm({ ...projectForm, key: event.target.value })
                  }
                  pattern="[A-Za-z][A-Za-z0-9]{1,9}"
                  required
                  value={projectForm.key}
                />
              </label>
              <label>
                Description
                <textarea
                  maxLength={2000}
                  onChange={(event) =>
                    setProjectForm({
                      ...projectForm,
                      description: event.target.value,
                    })
                  }
                  rows={3}
                  value={projectForm.description}
                />
              </label>
              <div className="project-form-actions">
                <button className="button button-primary" disabled={isSaving} type="submit">
                  {isSaving ? "Saving…" : "Save project"}
                </button>
                <button
                  className="button button-danger"
                  disabled={isSaving}
                  onClick={handleArchive}
                  type="button"
                >
                  Archive project
                </button>
              </div>
            </form>
          </section>
        )}

        {activeTab === "members" && (
        <section className="workspace-panel" aria-labelledby="project-members-heading">
          <div className="workspace-panel-heading">
            <div>
              <p className="eyebrow">PROJECT TEAM</p>
              <h2 id="project-members-heading">Project members</h2>
            </div>
            {memberPagination && (
              <span className="member-count">
                {memberPagination.total} {memberPagination.total === 1 ? "member" : "members"}
              </span>
            )}
          </div>

          {permissions.canManageMembers && project.status === "ACTIVE" && (
            <form className="project-member-add-form" onSubmit={handleAddMember}>
              <label>
                Existing workspace member
                <select
                  onChange={(event) => setAddUserId(event.target.value)}
                  required
                  value={addUserId}
                >
                  <option value="">Select a workspace member</option>
                  {addableWorkspaceMembers.map((workspaceMember) => (
                    <option key={workspaceMember.id} value={workspaceMember.user.id}>
                      {workspaceMember.user.name} ({workspaceMember.user.email})
                    </option>
                  ))}
                </select>
              </label>
              {addableWorkspaceMembers.length === 0 && (
                <p className="workspace-panel-copy">
                  All active workspace members are already in this project.
                </p>
              )}
              <RoleChoices
                label="Project roles"
                onChange={handleAddRoleToggle}
                selectedRoles={addRoles}
              />
              <button
                className="button button-primary"
                disabled={isSaving || !addUserId || addRoles.length === 0}
                type="submit"
              >
                {isSaving ? "Adding…" : "Add project member"}
              </button>
            </form>
          )}

          {members.length === 0 ? (
            <p className="workspace-panel-copy">No project members yet.</p>
          ) : (
            <div className="member-table-wrap">
              <table className="member-table project-member-table">
                <thead>
                  <tr>
                    <th scope="col">Member</th>
                    <th scope="col">Project roles</th>
                    <th scope="col">Status</th>
                    {permissions.canManageMembers && <th scope="col">Manage</th>}
                  </tr>
                </thead>
                <tbody>
                  {members.map((member) => {
                    const selectedRoles = roleDrafts[member.id] ?? member.roles;
                    const rolesChanged =
                      selectedRoles.length !== member.roles.length ||
                      selectedRoles.some((role) => !member.roles.includes(role));
                    return (
                      <tr key={member.id}>
                        <td>
                          <strong>{member.user?.name || "Unavailable user"}</strong>
                          <span className="member-email">{member.user?.email}</span>
                        </td>
                        <td>
                          {permissions.canManageMembers &&
                          project.status === "ACTIVE" &&
                          member.membershipStatus === "ACTIVE" ? (
                            <div className="project-inline-roles">
                              {PROJECT_ROLES.map((role) => (
                                <label className="project-role-choice" key={role}>
                                  <input
                                    checked={selectedRoles.includes(role)}
                                    onChange={() => handleRoleToggle(member.id, role)}
                                    type="checkbox"
                                  />
                                  {roleLabel(role)}
                                </label>
                              ))}
                            </div>
                          ) : (
                            member.roles.map((role) => (
                              <span className="project-role-chip" key={role}>
                                {roleLabel(role)}
                              </span>
                            ))
                          )}
                        </td>
                        <td>
                          <span className={`member-status status-${member.membershipStatus.toLowerCase()}`}>
                            {member.membershipStatus}
                          </span>
                        </td>
                        {permissions.canManageMembers && (
                          <td>
                            {member.membershipStatus === "ACTIVE" &&
                              project.status === "ACTIVE" && (
                                <div className="project-member-actions">
                                  <button
                                    className="button button-quiet button-small"
                                    disabled={isSaving || !rolesChanged || selectedRoles.length === 0}
                                    onClick={() => handleSaveRoles(member)}
                                    type="button"
                                  >
                                    Save roles
                                  </button>
                                  <button
                                    className="button button-danger button-small"
                                    disabled={isSaving}
                                    onClick={() => handleRemoveMember(member)}
                                    type="button"
                                  >
                                    Remove
                                  </button>
                                </div>
                              )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {memberPagination && memberPagination.totalPages > 1 && (
            <div className="member-pagination">
              <button
                className="button button-quiet button-small"
                disabled={memberPage <= 1}
                onClick={() => setMemberPage((current) => current - 1)}
                type="button"
              >
                Previous
              </button>
              <span>Page {memberPagination.page} of {memberPagination.totalPages}</span>
              <button
                className="button button-quiet button-small"
                disabled={memberPage >= memberPagination.totalPages}
                onClick={() => setMemberPage((current) => current + 1)}
                type="button"
              >
                Next
              </button>
            </div>
          )}
        </section>
        )}

        {activeTab === "members" && permissions.canInvite && project.status === "ACTIVE" && (
          <section className="workspace-panel" aria-labelledby="project-invitations-heading">
            <div className="workspace-panel-heading">
              <div>
                <p className="eyebrow">PROJECT INVITATIONS</p>
                <h2 id="project-invitations-heading">Invite by email</h2>
              </div>
            </div>
            <p className="workspace-panel-copy">
              Invitations are shared manually and expire after seven days by default.
              Invitees must already have active membership in this workspace before
              they can accept.
            </p>
            <form className="project-invitation-form" onSubmit={handleCreateInvitation}>
              <label>
                Email address
                <input
                  autoComplete="email"
                  maxLength={254}
                  onChange={(event) => setInvitedEmail(event.target.value)}
                  required
                  type="email"
                  value={invitedEmail}
                />
              </label>
              <RoleChoices
                label="Initial project roles"
                onChange={handleInviteRoleToggle}
                selectedRoles={invitedRoles}
              />
              <button className="button button-primary" disabled={isSaving || invitedRoles.length === 0} type="submit">
                {isSaving ? "Creating…" : "Create project invitation"}
              </button>
            </form>
            {invitationLink && (
              <div className="onboarding-secret-display onboarding-link-display">
                <input aria-label="Project invitation link" readOnly value={invitationLink} />
                <button className="button button-quiet button-small" onClick={handleCopyLink} type="button">
                  Copy link
                </button>
              </div>
            )}
            {invitations.length === 0 ? (
              <p className="workspace-panel-copy">No project invitations yet.</p>
            ) : (
              <ul className="onboarding-request-list">
                {invitations.map((invitation) => (
                  <li key={invitation.id}>
                    <div>
                      <strong>{invitation.invitedEmail}</strong>
                      <span>
                        {invitation.roles.map(roleLabel).join(", ")} · Expires{" "}
                        {formatDate(invitation.expiresAt)}
                      </span>
                    </div>
                    <span className={`workspace-status status-${invitation.status.toLowerCase()}`}>
                      {invitation.status}
                    </span>
                    {invitation.status === "PENDING" && (
                      <button
                        className="button button-danger button-small"
                        disabled={isSaving}
                        onClick={() => handleRevokeInvitation(invitation)}
                        type="button"
                      >
                        Revoke
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {invitationPagination && invitationPagination.totalPages > 1 && (
              <div className="member-pagination">
                <button
                  className="button button-quiet button-small"
                  disabled={invitationPage <= 1}
                  onClick={() => setInvitationPage((current) => current - 1)}
                  type="button"
                >
                  Previous
                </button>
                <span>Page {invitationPagination.page} of {invitationPagination.totalPages}</span>
                <button
                  className="button button-quiet button-small"
                  disabled={invitationPage >= invitationPagination.totalPages}
                  onClick={() => setInvitationPage((current) => current + 1)}
                  type="button"
                >
                  Next
                </button>
              </div>
            )}
          </section>
        )}
      </main>
    </AppShell>
  );
}

export default ProjectPage;
