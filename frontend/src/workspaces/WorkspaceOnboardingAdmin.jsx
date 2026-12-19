import { useEffect, useState } from "react";
import {
  createWorkspaceInvitation,
  getWorkspaceInvitations,
  revokeWorkspaceInvitation,
  updateWorkspaceJoinCode,
} from "./workspaceApi.js";
import WorkspaceJoinRequestsPanel from "./WorkspaceJoinRequestsPanel.jsx";

const formatDate = (value) =>
  value
    ? new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value))
    : "—";

function WorkspaceOnboardingAdmin({
  accessToken,
  workspace,
  onJoinCodeEnabledChange,
  onDataChanged,
}) {
  const [invitations, setInvitations] = useState([]);
  const [invitationPagination, setInvitationPagination] = useState(null);
  const [invitationPage, setInvitationPage] = useState(1);
  const [invitationEmail, setInvitationEmail] = useState("");
  const [invitationLink, setInvitationLink] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadOnboardingData = async () => {
    setIsLoading(true);
    try {
      const invitationData = await getWorkspaceInvitations(
        accessToken,
        workspace.id,
        invitationPage,
      );
      setInvitations(invitationData.invitations);
      setInvitationPagination(invitationData.pagination);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    getWorkspaceInvitations(accessToken, workspace.id, invitationPage)
      .then((invitationData) => {
        if (active) {
          setInvitations(invitationData.invitations);
          setInvitationPagination(invitationData.pagination);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.message);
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
  }, [accessToken, invitationPage, workspace.id]);

  const handleJoinCodeAction = async (action) => {
    setError("");
    setNotice("");
    setIsSaving(true);
    try {
      const data = await updateWorkspaceJoinCode(
        accessToken,
        workspace.id,
        action,
      );
      onJoinCodeEnabledChange(data.joinCodeEnabled);
      setJoinCode(data.joinCode || "");
      setNotice(
        action === "DISABLE"
          ? "Join-code requests are disabled. Existing requests are unchanged."
          : data.joinCode
            ? "Share this new code with people you want to invite to request access."
            : "Join-code requests enabled. Regenerate the code if you need to share a new one.",
      );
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
      const data = await createWorkspaceInvitation(
        accessToken,
        workspace.id,
        invitationEmail,
      );
      const link = `${window.location.origin}/invitations/accept/${encodeURIComponent(data.invitationToken)}`;
      setInvitationLink(link);
      setInvitationEmail("");
      setNotice(
        "Invitation created. Share the link manually; no email is sent.",
      );
      await loadOnboardingData();
      onDataChanged();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopy = async (value, label) => {
    setError("");
    try {
      await navigator.clipboard.writeText(value);
      setNotice(`${label} copied to clipboard.`);
    } catch {
      setError("Clipboard access failed. Select and copy the value manually.");
    }
  };

  const handleInvitationRevoke = async (invitation) => {
    if (!window.confirm(`Revoke the invitation for ${invitation.invitedEmail}?`)) {
      return;
    }
    setError("");
    setIsSaving(true);
    try {
      await revokeWorkspaceInvitation(
        accessToken,
        workspace.id,
        invitation.id,
      );
      await loadOnboardingData();
      onDataChanged();
      setNotice("Invitation revoked.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="workspace-panel onboarding-admin-panel" aria-labelledby="onboarding-admin-heading">
      <div className="workspace-panel-heading">
        <div>
          <p className="eyebrow">WORKSPACE ONBOARDING</p>
          <h2 id="onboarding-admin-heading">Invitations & join requests</h2>
        </div>
      </div>
      {notice && (
        <p className="form-success" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="onboarding-admin-grid">
        <section className="onboarding-admin-card" aria-labelledby="join-code-heading">
          <p className="eyebrow">JOIN CODE</p>
          <h3 id="join-code-heading">
            {workspace.joinCodeEnabled ? "Code joining is enabled" : "Code joining is disabled"}
          </h3>
          <p className="workspace-panel-copy">
            A valid code lets a signed-in user request membership; it never
            grants access by itself.
          </p>
          {workspace.joinCodeEnabled ? (
            <button
              className="button button-quiet"
              disabled={isSaving}
              onClick={() => handleJoinCodeAction("DISABLE")}
              type="button"
            >
              Disable join code
            </button>
          ) : (
            <button
              className="button button-quiet"
              disabled={isSaving}
              onClick={() => handleJoinCodeAction("ENABLE")}
              type="button"
            >
              Enable join code
            </button>
          )}
          <button
            className="button button-primary"
            disabled={isSaving}
            onClick={() => handleJoinCodeAction("REGENERATE")}
            type="button"
          >
            {workspace.joinCodeEnabled ? "Regenerate code" : "Generate and enable"}
          </button>
          {joinCode && (
            <div className="onboarding-secret-display">
              <code>{joinCode}</code>
              <button
                className="button button-quiet button-small"
                onClick={() => handleCopy(joinCode, "Join code")}
                type="button"
              >
                Copy
              </button>
            </div>
          )}
        </section>

        <section className="onboarding-admin-card" aria-labelledby="invite-heading">
          <p className="eyebrow">INVITATIONS</p>
          <h3 id="invite-heading">Invite by email</h3>
          <p className="workspace-panel-copy">
            Invitations expire after seven days by default and always create a
            MEMBER role. Share the link yourself.
          </p>
          <form className="workspace-form" onSubmit={handleCreateInvitation}>
            <label>
              Email address
              <input
                autoComplete="email"
                maxLength={254}
                onChange={(event) => setInvitationEmail(event.target.value)}
                required
                type="email"
                value={invitationEmail}
              />
            </label>
            <button
              className="button button-primary"
              disabled={isSaving}
              type="submit"
            >
              {isSaving ? "Creating…" : "Create invitation"}
            </button>
          </form>
          {invitationLink && (
            <div className="onboarding-secret-display onboarding-link-display">
              <input
                aria-label="Invitation link"
                readOnly
                value={invitationLink}
              />
              <button
                className="button button-quiet button-small"
                onClick={() => handleCopy(invitationLink, "Invitation link")}
                type="button"
              >
                Copy link
              </button>
            </div>
          )}
        </section>
      </div>

      <section className="onboarding-admin-list" aria-labelledby="invitation-list-heading">
        <div className="workspace-panel-heading">
          <h3 id="invitation-list-heading">Workspace invitations</h3>
        </div>
        {isLoading ? (
          <p className="workspace-loading">Loading invitations…</p>
        ) : invitations.length === 0 ? (
          <p className="workspace-panel-copy">No invitations yet.</p>
        ) : (
          <ul className="onboarding-request-list">
            {invitations.map((invitation) => (
              <li key={invitation.id}>
                <div>
                  <strong>{invitation.invitedEmail}</strong>
                  <span>
                    {invitation.initialWorkspaceRole} · Expires{" "}
                    {formatDate(invitation.expiresAt)}
                  </span>
                </div>
                <span
                  className={`workspace-status status-${invitation.status.toLowerCase()}`}
                >
                  {invitation.status}
                </span>
                {invitation.status === "PENDING" && (
                  <button
                    className="button button-danger button-small"
                    disabled={isSaving}
                    onClick={() => handleInvitationRevoke(invitation)}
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
              onClick={() => setInvitationPage(invitationPage - 1)}
              type="button"
            >
              Previous
            </button>
            <span>
              Page {invitationPagination.page} of{" "}
              {invitationPagination.totalPages}
            </span>
            <button
              className="button button-quiet button-small"
              disabled={invitationPage >= invitationPagination.totalPages}
              onClick={() => setInvitationPage(invitationPage + 1)}
              type="button"
            >
              Next
            </button>
          </div>
        )}
      </section>

      <WorkspaceJoinRequestsPanel
        accessToken={accessToken}
        embedded
        onDataChanged={onDataChanged}
        workspaceId={workspace.id}
      />
    </section>
  );
}

export default WorkspaceOnboardingAdmin;
