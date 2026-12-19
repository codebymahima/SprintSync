import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/useAuth.js";
import {
  getWorkspace,
  getWorkspaceJoinRequests,
  getWorkspaceMembers,
  getWorkspaces,
  updateWorkspace,
  updateWorkspaceMember,
} from "../workspaces/workspaceApi.js";
import WorkspaceOnboardingAdmin from "../workspaces/WorkspaceOnboardingAdmin.jsx";
import WorkspaceJoinRequestsPanel from "../workspaces/WorkspaceJoinRequestsPanel.jsx";
import ProjectList from "../projects/ProjectList.jsx";
import AppShell from "../components/AppShell.jsx";

const formatDate = (value) =>
  value
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
        new Date(value),
      )
    : "—";

function WorkspacePage() {
  const { accessToken, logout, user } = useAuth();
  const { workspaceId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const workspaceTabs = ["overview", "projects", "members", "settings", "requests"];
  const requestedTab = searchParams.get("tab");
  const activeTab = workspaceTabs.includes(requestedTab) ? requestedTab : "overview";
  const selectTab = (tab) => setSearchParams(tab === "overview" ? {} : { tab });
  const [workspace, setWorkspace] = useState(null);
  const [membership, setMembership] = useState(null);
  const [workspaces, setWorkspaces] = useState([]);
  const [members, setMembers] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [loadedWorkspaceId, setLoadedWorkspaceId] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(location.state?.notice || "");
  const [settings, setSettings] = useState({
    name: "",
    description: "",
    employeeIdRequired: false,
  });
  const [employeeIdDrafts, setEmployeeIdDrafts] = useState({});
  const [projectSummary, setProjectSummary] = useState(null);
  const [pendingRequestResult, setPendingRequestResult] = useState({
    workspaceId: null,
    count: null,
    error: "",
  });
  const loadRequestId = useRef(0);
  const canManage =
    ["OWNER", "ADMIN"].includes(membership?.workspaceRole) &&
    workspace?.status === "ACTIVE";
  const handleProjectsLoaded = useCallback((summary) => {
    setProjectSummary(summary);
  }, []);
  const pendingRequestCount =
    pendingRequestResult.workspaceId === workspaceId
      ? pendingRequestResult.count
      : null;
  const pendingRequestError =
    pendingRequestResult.workspaceId === workspaceId
      ? pendingRequestResult.error
      : "";
  const isLoadingPendingRequests =
    canManage &&
    (pendingRequestResult.workspaceId !== workspaceId ||
      (pendingRequestCount === null && !pendingRequestError));
  const refreshPendingRequestCount = useCallback(async () => {
    if (!canManage) {
      return;
    }
    setPendingRequestResult({ workspaceId, count: null, error: "" });
    try {
      const data = await getWorkspaceJoinRequests(accessToken, workspaceId, 1);
      setPendingRequestResult({
        workspaceId,
        count: data.pagination.total,
        error: "",
      });
    } catch (requestError) {
      setPendingRequestResult({
        workspaceId,
        count: null,
        error: requestError.message,
      });
    }
  }, [accessToken, canManage, workspaceId]);

  const fetchWorkspaceData = useCallback(
    () =>
      Promise.all([
        getWorkspace(accessToken, workspaceId),
        getWorkspaces(accessToken),
        getWorkspaceMembers(accessToken, workspaceId, page),
      ]),
    [accessToken, page, workspaceId],
  );

  useEffect(() => {
    let active = true;
    const requestId = ++loadRequestId.current;

    fetchWorkspaceData()
      .then(([details, workspaceList, directory]) => {
        if (!active || requestId !== loadRequestId.current) {
          return;
        }
        setWorkspace(details.workspace);
        setMembership(details.membership);
        setWorkspaces(workspaceList.workspaces);
        setMembers(directory.members);
        setPagination(directory.pagination);
        setSettings({
          name: details.workspace.name,
          description: details.workspace.description,
          employeeIdRequired: details.workspace.employeeIdRequired,
        });
        setError("");
        setLoadedWorkspaceId(workspaceId);
      })
      .catch((requestError) => {
        if (active && requestId === loadRequestId.current) {
          setWorkspace(null);
          setMembership(null);
          setError(requestError.message);
          setLoadedWorkspaceId(workspaceId);
        }
      })
      .finally(() => {
        if (active && requestId === loadRequestId.current) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [fetchWorkspaceData, workspaceId]);

  useEffect(() => {
    if (!canManage) {
      return undefined;
    }

    let active = true;
    getWorkspaceJoinRequests(accessToken, workspaceId, 1)
      .then((data) => {
        if (active) {
          setPendingRequestResult({
            workspaceId,
            count: data.pagination.total,
            error: "",
          });
        }
      })
      .catch((requestError) => {
        if (active) {
          setPendingRequestResult({
            workspaceId,
            count: null,
            error: requestError.message,
          });
        }
      });

    return () => {
      active = false;
    };
  }, [accessToken, canManage, workspaceId]);

  const refreshWorkspace = async () => {
    const requestId = ++loadRequestId.current;
    try {
      const [details, workspaceList, directory] = await fetchWorkspaceData();
      if (requestId !== loadRequestId.current) {
        return false;
      }
      setWorkspace(details.workspace);
      setMembership(details.membership);
      setWorkspaces(workspaceList.workspaces);
      setMembers(directory.members);
      setPagination(directory.pagination);
      setSettings({
        name: details.workspace.name,
        description: details.workspace.description,
        employeeIdRequired: details.workspace.employeeIdRequired,
      });
      setError("");
      setLoadedWorkspaceId(workspaceId);
      return true;
    } catch (requestError) {
      if (requestId === loadRequestId.current) {
        setError(requestError.message);
      }
      return false;
    }
  };

  const refreshWorkspaceAfterOnboarding = async () => {
    const refreshed = await refreshWorkspace();
    if (refreshed) {
      await refreshPendingRequestCount();
    }
    return refreshed;
  };

  const handleLogout = async () => {
    setError("");
    try {
      await logout();
      navigate("/", { replace: true });
    } catch (logoutError) {
      setError(logoutError.message);
    }
  };

  const handleSettingsSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setIsSaving(true);
    try {
      const data = await updateWorkspace(accessToken, workspaceId, settings);
      setWorkspace(data.workspace);
      setNotice("Workspace settings saved.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleMemberUpdate = async (member, update, confirmation) => {
    if (!window.confirm(confirmation)) {
      return;
    }
    setError("");
    setNotice("");
    setIsSaving(true);
    try {
      await updateWorkspaceMember(
        accessToken,
        workspaceId,
        member.id,
        update,
      );
      if (await refreshWorkspace()) {
        if (Object.hasOwn(update, "employeeId")) {
          setEmployeeIdDrafts((drafts) => {
            const nextDrafts = { ...drafts };
            delete nextDrafts[member.id];
            return nextDrafts;
          });
        }
        setNotice("Workspace membership updated.");
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading || loadedWorkspaceId !== workspaceId) {
    return <main className="loading-screen">Loading workspace…</main>;
  }

  if (!workspace) {
    return (
      <main className="dashboard-shell">
        <div className="workspace-error">
          <p className="form-error" role="alert">
            {error || "Workspace could not be loaded."}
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
        { label: "Projects", icon: "projects", active: activeTab === "projects", onClick: () => selectTab("projects") },
        ...(canManage
          ? [{
              label: "Pending requests",
              icon: "requests",
              active: activeTab === "requests",
              badge: pendingRequestCount || 0,
              badgeLabel: "pending requests",
              onClick: () => selectTab("requests"),
            }]
          : []),
        { label: "Members", icon: "members", active: activeTab === "members", onClick: () => selectTab("members") },
        ...(canManage
          ? [{ label: "Settings", icon: "settings", active: activeTab === "settings", onClick: () => selectTab("settings") }]
          : []),
      ]}
      onLogout={handleLogout}
      user={user}
      workspaceId={workspaceId}
      workspaces={workspaces}
    >
      <main className="dashboard-content workspace-content">
        <Link className="workspace-back-link" to="/app">
          ← All workspaces
        </Link>
        {notice && (
          <p className="form-success" role="status">
            {notice}
          </p>
        )}
        {error && (
          <p className="form-error workspace-alert" role="alert">
            {error}
          </p>
        )}
        <div className="workspace-heading">
          <div>
            <p className="eyebrow">WORKSPACE</p>
            <h1>{workspace.name}</h1>
            <p className="dashboard-lead">
              {workspace.description || "No workspace description yet."}
            </p>
          </div>
          <span className={`workspace-status status-${workspace.status.toLowerCase()}`}>
            {workspace.status}
          </span>
        </div>

        {activeTab === "overview" && (
        <section className="workspace-dashboard-overview">
          <div className="workspace-dashboard-stats">
            <article className="workspace-stat-card">
              <span className="workspace-stat-icon">PR</span>
              <span className="workspace-stat-label">Total projects</span>
              <strong>{projectSummary?.total ?? "—"}</strong>
              <small>Projects accessible in this workspace</small>
            </article>
            <article className="workspace-stat-card">
              <span className="workspace-stat-icon cyan">AC</span>
              <span className="workspace-stat-label">Active projects</span>
              <strong>{projectSummary?.active ?? "—"}</strong>
              <small>Currently accepting project work</small>
            </article>
            <article className="workspace-stat-card">
              <span className="workspace-stat-icon">YO</span>
              <span className="workspace-stat-label">Your workspace role</span>
              <strong className="workspace-stat-role">{membership.workspaceRole}</strong>
              <small>Workspace permissions</small>
            </article>
            {canManage && (
              <article className="workspace-stat-card workspace-request-stat-card">
                <span className="workspace-stat-icon">JR</span>
                <span className="workspace-stat-label">Pending requests</span>
                <strong aria-live="polite">
                  {isLoadingPendingRequests
                    ? "…"
                    : pendingRequestCount ?? "—"}
                </strong>
                {pendingRequestError ? (
                  <small role="alert">The request count could not be loaded.</small>
                ) : (
                  <small>People waiting to join your workspace</small>
                )}
                {pendingRequestError && (
                  <button
                    className="button button-quiet button-small"
                    onClick={() => void refreshPendingRequestCount()}
                    type="button"
                  >
                    Retry
                  </button>
                )}
                <button
                  className="button button-primary button-small"
                  onClick={() => selectTab("requests")}
                  type="button"
                >
                  Review requests
                </button>
              </article>
            )}
          </div>
          <section className="workspace-summary-card">
          <div>
            <span className="workspace-summary-label">Workspace status</span>
            <strong>{workspace.status}</strong>
          </div>
          <div>
            <span className="workspace-summary-label">Workspace slug</span>
            <strong>{workspace.slug}</strong>
          </div>
          <div>
            <span className="workspace-summary-label">Employee ID</span>
            <strong>
              {workspace.employeeIdRequired ? "Required" : "Optional"}
            </strong>
          </div>
          <div>
            <span className="workspace-summary-label">Created</span>
            <strong>{formatDate(workspace.createdAt)}</strong>
          </div>
          </section>
          <div className="workspace-quick-actions">
            <div>
              <p className="eyebrow">GET STARTED</p>
              <h2>Move the work forward</h2>
            </div>
            <div>
              <button className="button button-primary" onClick={() => selectTab("projects")} type="button">
                View projects
              </button>
              <button className="button button-quiet" onClick={() => selectTab(canManage ? "settings" : "members")} type="button">
                {canManage ? "Invite a member" : "View members"}
              </button>
            </div>
          </div>
          <ProjectList
            accessToken={accessToken}
            canCreate={canManage}
            onProjectsLoaded={handleProjectsLoaded}
            workspace={workspace}
          />
        </section>
        )}

        {activeTab === "projects" && (
          <ProjectList
            accessToken={accessToken}
            canCreate={canManage}
            onProjectsLoaded={handleProjectsLoaded}
            workspace={workspace}
          />
        )}

        {activeTab === "settings" && canManage && (
          <section className="workspace-panel" aria-labelledby="settings-heading" id="settings">
            <div className="workspace-panel-heading">
              <div>
                <p className="eyebrow">ADMINISTRATION</p>
                <h2 id="settings-heading">Workspace settings</h2>
              </div>
            </div>
            <form className="workspace-form workspace-settings-form" onSubmit={handleSettingsSubmit}>
              <label>
                Workspace name
                <input
                  maxLength={100}
                  onChange={(event) =>
                    setSettings({ ...settings, name: event.target.value })
                  }
                  required
                  value={settings.name}
                />
              </label>
              <label>
                Description
                <textarea
                  maxLength={2000}
                  onChange={(event) =>
                    setSettings({
                      ...settings,
                      description: event.target.value,
                    })
                  }
                  rows={3}
                  value={settings.description}
                />
              </label>
              <label className="workspace-checkbox">
                <input
                  checked={settings.employeeIdRequired}
                  onChange={(event) =>
                    setSettings({
                      ...settings,
                      employeeIdRequired: event.target.checked,
                    })
                  }
                  type="checkbox"
                />
                Require employee IDs for active members
              </label>
              <button
                className="button button-primary"
                disabled={isSaving}
                type="submit"
              >
                {isSaving ? "Saving…" : "Save settings"}
              </button>
            </form>
          </section>
        )}

        {activeTab === "settings" && canManage && (
          <WorkspaceOnboardingAdmin
            accessToken={accessToken}
            onDataChanged={refreshWorkspaceAfterOnboarding}
            onJoinCodeEnabledChange={(joinCodeEnabled) =>
              setWorkspace({ ...workspace, joinCodeEnabled })
            }
            workspace={workspace}
          />
        )}

        {activeTab === "requests" && canManage && (
          <section className="workspace-panel workspace-requests-panel">
            <WorkspaceJoinRequestsPanel
              accessToken={accessToken}
              onDataChanged={refreshPendingRequestCount}
              workspaceId={workspace.id}
            />
          </section>
        )}
        {activeTab === "requests" && !canManage && (
          <section className="workspace-panel" aria-live="polite">
            <p className="workspace-panel-copy">
              You do not have permission to review workspace join requests.
            </p>
          </section>
        )}

        {activeTab === "members" && <section className="workspace-panel" aria-labelledby="members-heading" id="members">
          <div className="workspace-panel-heading">
            <div>
              <p className="eyebrow">PEOPLE</p>
              <h2 id="members-heading">Member directory</h2>
            </div>
            {pagination && (
              <span className="member-count">
                {pagination.total}{" "}
                {pagination.total === 1 ? "membership" : "memberships"}
              </span>
            )}
          </div>
          <div className="member-table-wrap">
            <table className="member-table">
              <thead>
                <tr>
                  <th scope="col">Member</th>
                  <th scope="col">Employee ID</th>
                  <th scope="col">Role</th>
                  <th scope="col">Status</th>
                  <th scope="col">Joined</th>
                  {canManage && <th scope="col">Manage</th>}
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.id}>
                    <td>
                      <strong>{member.user?.name || "Unavailable user"}</strong>
                      <span className="member-email">{member.user?.email}</span>
                    </td>
                    <td>
                      {canManage &&
                      member.membershipStatus !== "REMOVED" &&
                      !(membership.workspaceRole === "ADMIN" &&
                        member.workspaceRole === "OWNER") ? (
                        <form
                          className="employee-id-form"
                          onSubmit={(event) => {
                            event.preventDefault();
                            handleMemberUpdate(
                              member,
                              {
                                employeeId:
                                  employeeIdDrafts[member.id] === ""
                                    ? null
                                    : employeeIdDrafts[member.id] ??
                                      member.employeeId,
                              },
                              "Update this member's employee ID?",
                            );
                          }}
                        >
                          <input
                            aria-label={`Employee ID for ${member.user?.name || "member"}`}
                            maxLength={64}
                            onChange={(event) =>
                              setEmployeeIdDrafts({
                                ...employeeIdDrafts,
                                [member.id]: event.target.value,
                              })
                            }
                            pattern="[A-Za-z0-9][A-Za-z0-9._-]{0,63}"
                            placeholder="Not set"
                            value={
                              employeeIdDrafts[member.id] ??
                              member.employeeId ??
                              ""
                            }
                          />
                          <button
                            className="button button-quiet button-small"
                            disabled={isSaving}
                            type="submit"
                          >
                            Save
                          </button>
                        </form>
                      ) : (
                        member.employeeId || "—"
                      )}
                    </td>
                    <td>{member.workspaceRole}</td>
                    <td>
                      <span
                        className={`member-status status-${member.membershipStatus.toLowerCase()}`}
                      >
                        {member.membershipStatus}
                      </span>
                    </td>
                    <td>{formatDate(member.joinedAt)}</td>
                    {canManage && (
                      <td>
                        {member.workspaceRole !== "OWNER" &&
                          member.membershipStatus !== "REMOVED" && (
                            <div className="member-actions">
                              {member.membershipStatus === "ACTIVE" &&
                              member.workspaceRole === "MEMBER" ? (
                                <button
                                  className="button button-quiet button-small"
                                  disabled={isSaving}
                                  onClick={() =>
                                    handleMemberUpdate(
                                      member,
                                      { workspaceRole: "ADMIN" },
                                      `Promote ${member.user?.name || "this member"} to workspace admin?`,
                                    )
                                  }
                                  type="button"
                                >
                                  Make admin
                                </button>
                              ) : member.membershipStatus === "ACTIVE" &&
                                member.workspaceRole === "ADMIN" ? (
                                <button
                                  className="button button-quiet button-small"
                                  disabled={isSaving}
                                  onClick={() =>
                                    handleMemberUpdate(
                                      member,
                                      { workspaceRole: "MEMBER" },
                                      `Demote ${member.user?.name || "this admin"} to member?`,
                                    )
                                  }
                                  type="button"
                                >
                                  Demote
                                </button>
                              ) : null}
                              {member.membershipStatus === "ACTIVE" ? (
                                <>
                                  <button
                                    className="button button-quiet button-small"
                                    disabled={isSaving}
                                    onClick={() =>
                                      handleMemberUpdate(
                                        member,
                                        { membershipStatus: "SUSPENDED" },
                                        `Suspend ${member.user?.name || "this member"}?`,
                                      )
                                    }
                                    type="button"
                                  >
                                    Suspend
                                  </button>
                                  <button
                                    className="button button-danger button-small"
                                    disabled={isSaving}
                                    onClick={() =>
                                      handleMemberUpdate(
                                        member,
                                        { membershipStatus: "REMOVED" },
                                        `Remove ${member.user?.name || "this member"} from this workspace? The account and membership record will be preserved.`,
                                      )
                                    }
                                    type="button"
                                  >
                                    Remove
                                  </button>
                                </>
                              ) : (
                                <button
                                  className="button button-quiet button-small"
                                  disabled={isSaving}
                                  onClick={() =>
                                    handleMemberUpdate(
                                      member,
                                      { membershipStatus: "ACTIVE" },
                                      `Reactivate ${member.user?.name || "this member"}?`,
                                    )
                                  }
                                  type="button"
                                >
                                  Reactivate
                                </button>
                              )}
                            </div>
                          )}
                      </td>
                    )}
                  </tr>
                ))}
                {members.length === 0 && (
                  <tr>
                    <td className="member-empty" colSpan={canManage ? 6 : 5}>
                      No workspace members found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {pagination && pagination.totalPages > 1 && (
            <div className="member-pagination">
              <button
                className="button button-quiet"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
                type="button"
              >
                Previous
              </button>
              <span>
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                className="button button-quiet"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage(page + 1)}
                type="button"
              >
                Next
              </button>
            </div>
          )}
        </section>}

        {activeTab === "settings" && !canManage && (
          <p className="workspace-panel-copy" role="status">
            You do not have permission to manage workspace settings.
          </p>
        )}
      </main>
    </AppShell>
  );
}

export default WorkspacePage;
