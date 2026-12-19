import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../auth/useAuth.js";
import {
  acceptProjectInvitation,
  previewProjectInvitation,
} from "../projects/projectApi.js";

function ProjectInvitationAcceptPage() {
  const { accessToken, isLoading, user } = useAuth();
  const { token } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [invitation, setInvitation] = useState(null);
  const [isAccepting, setIsAccepting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (isLoading || !user || !accessToken) {
      return () => {
        active = false;
      };
    }

    previewProjectInvitation(accessToken, token)
      .then((data) => {
        if (active) {
          setInvitation(data);
          setError("");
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
  }, [accessToken, isLoading, token, user]);

  const handleAccept = async () => {
    setError("");
    setIsAccepting(true);
    try {
      const data = await acceptProjectInvitation(accessToken, token);
      navigate(`/app/projects/${data.project.id}`, {
        replace: true,
        state: { notice: `You joined ${data.project.name}.` },
      });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsAccepting(false);
    }
  };

  if (isLoading) {
    return <main className="loading-screen">Restoring your session…</main>;
  }

  if (!user) {
    const redirectTo = location.pathname;
    return (
      <main className="invitation-page">
        <section className="invitation-card">
          <p className="eyebrow">PROJECT INVITATION</p>
          <h1>Sign in to continue</h1>
          <p>
            Opening this link does not add project membership. Sign in with the
            invited email, then explicitly accept after meeting workspace
            membership requirements.
          </p>
          <div className="invitation-auth-actions">
            <Link className="button button-primary" state={{ redirectTo }} to="/login">
              Log in
            </Link>
            <Link className="button button-quiet" state={{ redirectTo }} to="/signup">
              Create account
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="invitation-page">
      <section className="invitation-card">
        <p className="eyebrow">PROJECT INVITATION</p>
        <h1>Accept your invitation</h1>
        <p className="invitation-current-account">
          Signed in as <strong>{user.email}</strong>
        </p>
        {!invitation && !error ? (
          <p className="workspace-loading">Checking invitation…</p>
        ) : invitation ? (
          <>
            {!invitation.emailMatches ? (
              <p className="form-error" role="alert">
                This invitation was sent to {invitation.invitation.invitedEmail}.
                Sign in with that email address to accept it.
              </p>
            ) : (
              <>
                <div className="invitation-workspace-summary">
                  <strong>{invitation.project.name} ({invitation.project.key})</strong>
                  <span>
                    Initial roles: {invitation.invitation.roles.join(", ")}.
                    Membership starts only after you confirm.
                  </span>
                  <span>Workspace: {invitation.workspace.name}</span>
                </div>
                {!invitation.hasWorkspaceMembership ? (
                  <p className="form-error" role="alert">
                    Join this workspace first. Complete workspace onboarding,
                    then reopen this project invitation.
                  </p>
                ) : (
                  <button
                    className="button button-primary"
                    disabled={isAccepting}
                    onClick={handleAccept}
                    type="button"
                  >
                    {isAccepting ? "Accepting…" : "Accept project invitation"}
                  </button>
                )}
              </>
            )}
          </>
        ) : (
          error && <p className="form-error" role="alert">{error}</p>
        )}
        {error && invitation && <p className="form-error" role="alert">{error}</p>}
        <Link className="back-link" to="/app">
          Back to workspaces
        </Link>
      </section>
    </main>
  );
}

export default ProjectInvitationAcceptPage;
