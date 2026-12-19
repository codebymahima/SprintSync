import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/useAuth.js";
import WorkspaceForm from "../workspaces/WorkspaceForm.jsx";
import WorkspaceOnboardingPanel from "../workspaces/WorkspaceOnboardingPanel.jsx";
import { getWorkspaces } from "../workspaces/workspaceApi.js";
import AppShell from "../components/AppShell.jsx";
import MyTasksDashboard from "../tasks/MyTasksDashboard.jsx";

function DashboardPage() {
  const { accessToken, logout, user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeView = searchParams.get("view") === "tasks" ? "tasks" : "overview";
  const [workspaces, setWorkspaces] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getWorkspaces(accessToken)
      .then((data) => {
        if (active) {
          setWorkspaces(data.workspaces);
          setLoadError("");
        }
      })
      .catch((requestError) => {
        if (active) {
          setLoadError(requestError.message);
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
  }, [accessToken]);

  const handleWorkspaceRetry = async () => {
    setIsLoading(true);
    setLoadError("");
    try {
      const data = await getWorkspaces(accessToken);
      setWorkspaces(data.workspaces);
    } catch (requestError) {
      setLoadError(requestError.message);
    } finally {
      setIsLoading(false);
    }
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

  const handleWorkspaceCreated = (workspace) => {
    navigate(`/app/workspaces/${workspace.id}`, {
      replace: true,
      state: { notice: "Workspace created successfully." },
    });
  };

  return (
    <AppShell
      accessToken={accessToken}
      navItems={[
        { label: "Overview", icon: "overview", to: "/app", active: activeView === "overview" },
        { label: "Projects", icon: "projects", to: "/app#workspaces" },
        {
          label: "My Tasks",
          icon: "board",
          active: activeView === "tasks",
          onClick: () => setSearchParams({ view: "tasks" }),
        },
        { label: "Onboarding", icon: "members", to: "/app#onboarding" },
      ]}
      onLogout={handleLogout}
      user={user}
      workspaces={workspaces}
    >
      <main className="dashboard-content">
        {activeView === "tasks" ? (
          <section className="my-tasks-page">
            <div className="workspace-list-heading">
              <div>
                <p className="eyebrow">PERSONAL WORKSPACE</p>
                <h1>My tasks</h1>
                <p className="dashboard-lead">
                  A live view of tasks assigned to you across projects you can access.
                </p>
              </div>
            </div>
            {isLoading ? (
              <p className="workspace-loading">Loading your workspace access…</p>
            ) : loadError ? (
              <section className="workspace-empty-state">
                <p className="form-error" role="alert">{loadError}</p>
                <button className="button button-quiet" onClick={handleWorkspaceRetry} type="button">
                  Try again
                </button>
              </section>
            ) : (
              <MyTasksDashboard
                accessToken={accessToken}
                userId={user.id}
                workspaces={workspaces}
              />
            )}
          </section>
        ) : (
          <>
        <div className="workspace-list-heading">
          <div>
            <h1>Welcome, {user.name}.</h1>
            <p className="dashboard-lead">
              Your work, teams, and projects — all in one place. Select a
              workspace to continue or create one for your team.
            </p>
          </div>
          {workspaces.length > 0 && (
            <button
              className="button button-primary"
              onClick={() => setShowCreateForm(!showCreateForm)}
              type="button"
            >
              {showCreateForm ? "Close form" : "Create workspace"}
            </button>
          )}
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {isLoading ? (
          <p className="workspace-loading">Loading your workspaces…</p>
        ) : loadError ? (
          <section className="workspace-empty-state">
            <p className="form-error" role="alert">
              {loadError}
            </p>
            <button
              className="button button-quiet"
              onClick={handleWorkspaceRetry}
              type="button"
            >
              Try again
            </button>
          </section>
        ) : workspaces.length === 0 ? (
          <>
            <section className="workspace-empty-state">
              <div className="empty-state-icon" aria-hidden="true">+</div>
              <h2>Start with a workspace</h2>
              <p>
                Create a workspace to bring your teammates and Scrum work
                together. No workspace is created automatically.
              </p>
              <WorkspaceForm
                accessToken={accessToken}
                onCreated={handleWorkspaceCreated}
              />
            </section>
            <div id="onboarding">
              <WorkspaceOnboardingPanel accessToken={accessToken} />
            </div>
          </>
        ) : (
          <>
            {showCreateForm && (
              <section className="workspace-create-panel">
                <div>
                  <p className="eyebrow">NEW WORKSPACE</p>
                  <h2>Create a workspace</h2>
                </div>
                <WorkspaceForm
                  accessToken={accessToken}
                  onCreated={handleWorkspaceCreated}
                />
              </section>
            )}
            <section className="workspace-grid" aria-label="Accessible workspaces" id="workspaces">
              {workspaces.map((workspace) => (
                <Link
                  className="workspace-card"
                  key={workspace.id}
                  to={`/app/workspaces/${workspace.id}`}
                >
                  <div className="workspace-card-heading">
                    <span className="workspace-card-mark">
                      {workspace.name.charAt(0).toUpperCase()}
                    </span>
                    <span
                      className={`workspace-status status-${workspace.status.toLowerCase()}`}
                    >
                      {workspace.status}
                    </span>
                  </div>
                  <h2>{workspace.name}</h2>
                  <p>{workspace.description || "No description provided."}</p>
                  <div className="workspace-card-footer">
                    <span>{workspace.membership.workspaceRole}</span>
                    <span>Open workspace →</span>
                  </div>
                </Link>
              ))}
            </section>
            <div id="onboarding">
              <WorkspaceOnboardingPanel accessToken={accessToken} />
            </div>
          </>
        )}
        <section className="account-card dashboard-account-card">
          <div>
            <p className="eyebrow">ACCOUNT DETAILS</p>
            <h2>Your profile</h2>
            <p className="account-email">{user.email}</p>
          </div>
          <span className="account-status">Account active</span>
        </section>
          </>
        )}
      </main>
    </AppShell>
  );
}

export default DashboardPage;
