import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../auth/useAuth.js";
import {
  acceptWorkspaceInvitation,
  previewWorkspaceInvitation,
} from "../workspaces/workspaceApi.js";

function InvitationAcceptPage() {
  const { accessToken, isLoading, user } = useAuth();
  const { token } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [invitation, setInvitation] = useState(null);
  const [employeeId, setEmployeeId] = useState("");
  const [isAccepting, setIsAccepting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (isLoading || !user || !accessToken) {
      return () => {
        active = false;
      };
    }

    previewWorkspaceInvitation(accessToken, token)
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
      })
    return () => {
      active = false;
    };
  }, [accessToken, isLoading, token, user]);

  const handleAccept = async (event) => {
    event.preventDefault();
    setError("");
    setIsAccepting(true);
    try {
      const data = await acceptWorkspaceInvitation(
        accessToken,
        token,
        employeeId.trim() || undefined,
      );
      navigate(`/app/workspaces/${data.workspace.id}`, {
        replace: true,
        state: { notice: `You joined ${data.workspace.name}.` },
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
          <p className="eyebrow">WORKSPACE INVITATION</p>
          <h1>Sign in to continue</h1>
          <p>
            Opening this link does not join a workspace. Sign in or create an
            account with the invited email, then explicitly accept.
          </p>
          <div className="invitation-auth-actions">
            <Link
              className="button button-primary"
              state={{ redirectTo }}
              to="/login"
            >
              Log in
            </Link>
            <Link
              className="button button-quiet"
              state={{ redirectTo }}
              to="/signup"
            >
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
        <p className="eyebrow">WORKSPACE INVITATION</p>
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
                Log in with that email address to accept it.
              </p>
            ) : (
              <>
                <div className="invitation-workspace-summary">
                  <strong>{invitation.workspace.name}</strong>
                  <span>
                    You will join as a MEMBER. Your access starts only after
                    you confirm below.
                  </span>
                </div>
                <form className="workspace-form" onSubmit={handleAccept}>
                  <label>
                    Employee ID{" "}
                    {!invitation.workspace.employeeIdRequired && (
                      <span className="optional-label">Optional</span>
                    )}
                    <input
                      autoComplete="off"
                      maxLength={64}
                      onChange={(event) => setEmployeeId(event.target.value)}
                      pattern="[A-Za-z0-9][A-Za-z0-9._-]{0,63}"
                      required={invitation.workspace.employeeIdRequired}
                      value={employeeId}
                    />
                  </label>
                  {error && (
                    <p className="form-error" role="alert">
                      {error}
                    </p>
                  )}
                  <button
                    className="button button-primary"
                    disabled={isAccepting}
                    type="submit"
                  >
                    {isAccepting ? "Accepting…" : "Accept invitation"}
                  </button>
                </form>
              </>
            )}
          </>
        ) : (
          error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )
        )}
        <Link className="back-link" to="/app">
          Back to workspaces
        </Link>
      </section>
    </main>
  );
}

export default InvitationAcceptPage;
