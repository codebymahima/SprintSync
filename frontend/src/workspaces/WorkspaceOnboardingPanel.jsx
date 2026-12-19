import { useEffect, useState } from "react";
import {
  getMyWorkspaceJoinRequests,
  submitWorkspaceJoinRequest,
  validateWorkspaceJoinCode,
} from "./workspaceApi.js";

const formatDate = (value) =>
  value
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
        new Date(value),
      )
    : "—";

function WorkspaceOnboardingPanel({ accessToken }) {
  const [joinCode, setJoinCode] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [validatedWorkspace, setValidatedWorkspace] = useState(null);
  const [requests, setRequests] = useState([]);
  const [isLoadingRequests, setIsLoadingRequests] = useState(true);
  const [isValidating, setIsValidating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadRequests = async () => {
    setIsLoadingRequests(true);
    try {
      const data = await getMyWorkspaceJoinRequests(accessToken);
      setRequests(data.requests);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsLoadingRequests(false);
    }
  };

  useEffect(() => {
    let active = true;
    getMyWorkspaceJoinRequests(accessToken)
      .then((data) => {
        if (active) {
          setRequests(data.requests);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.message);
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingRequests(false);
        }
      });

    return () => {
      active = false;
    };
  }, [accessToken]);

  const handleValidateCode = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setValidatedWorkspace(null);
    setEmployeeId("");
    setIsValidating(true);
    try {
      const data = await validateWorkspaceJoinCode(accessToken, joinCode);
      setValidatedWorkspace(data.workspace);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsValidating(false);
    }
  };

  const handleSubmitRequest = async (event) => {
    event.preventDefault();
    if (!validatedWorkspace) {
      return;
    }
    setError("");
    setNotice("");
    setIsSubmitting(true);
    try {
      await submitWorkspaceJoinRequest(accessToken, {
        joinCode,
        employeeId: employeeId.trim() || undefined,
      });
      setNotice(`Your request to join ${validatedWorkspace.name} was sent.`);
      setJoinCode("");
      setEmployeeId("");
      setValidatedWorkspace(null);
      await loadRequests();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="workspace-onboarding-panel" aria-label="Join a workspace">
      <div className="workspace-onboarding-form-panel">
        <p className="eyebrow">JOIN A TEAM</p>
        <h2>Have a workspace code?</h2>
        <p className="workspace-panel-copy">
          A code identifies the workspace. An owner or admin still needs to
          approve your membership request.
        </p>
        <form className="workspace-form" onSubmit={handleValidateCode}>
          <label>
            Join code
            <input
              autoComplete="off"
              maxLength={70}
              onChange={(event) => {
                setJoinCode(event.target.value);
                setValidatedWorkspace(null);
                setNotice("");
              }}
              placeholder="Enter your workspace code"
              required
              value={joinCode}
            />
          </label>
          <button
            className="button button-quiet"
            disabled={isValidating || !joinCode.trim()}
            type="submit"
          >
            {isValidating ? "Checking code…" : "Validate code"}
          </button>
        </form>

        {validatedWorkspace && (
          <form
            className="workspace-join-confirmation"
            onSubmit={handleSubmitRequest}
          >
            <p className="join-code-workspace-name">
              Request access to <strong>{validatedWorkspace.name}</strong>
            </p>
            <label>
              Employee ID{" "}
              {!validatedWorkspace.employeeIdRequired && (
                <span className="optional-label">Optional</span>
              )}
              <input
                autoComplete="off"
                maxLength={64}
                onChange={(event) => setEmployeeId(event.target.value)}
                pattern="[A-Za-z0-9][A-Za-z0-9._-]{0,63}"
                placeholder="e.g. EMP-104"
                required={validatedWorkspace.employeeIdRequired}
                value={employeeId}
              />
            </label>
            <button
              className="button button-primary"
              disabled={isSubmitting}
              type="submit"
            >
              {isSubmitting ? "Sending request…" : "Request to join"}
            </button>
          </form>
        )}
      </div>

      <div className="workspace-request-status-panel">
        <p className="eyebrow">YOUR REQUESTS</p>
        <h2>Join request status</h2>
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
        {isLoadingRequests ? (
          <p className="workspace-loading">Loading requests…</p>
        ) : requests.length === 0 ? (
          <p className="workspace-panel-copy">
            You have no workspace join requests.
          </p>
        ) : (
          <ul className="onboarding-request-list">
            {requests.map((request) => (
              <li key={request.id}>
                <div>
                  <strong>
                    {request.workspace?.name || "Workspace"}
                  </strong>
                  <span>
                    Requested {formatDate(request.createdAt)}
                    {request.employeeId ? ` · ${request.employeeId}` : ""}
                  </span>
                  {request.rejectionReason && (
                    <span className="request-rejection-reason">
                      Reason: {request.rejectionReason}
                    </span>
                  )}
                </div>
                <span
                  className={`workspace-status status-${request.status.toLowerCase()}`}
                >
                  {request.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export default WorkspaceOnboardingPanel;
