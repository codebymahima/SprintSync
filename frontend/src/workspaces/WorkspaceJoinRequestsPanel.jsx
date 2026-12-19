import { useEffect, useState } from "react";
import {
  cancelWorkspaceJoinRequest,
  getWorkspaceJoinRequests,
  reviewWorkspaceJoinRequest,
} from "./workspaceApi.js";

const formatDate = (value) =>
  value
    ? new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value))
    : "—";

function WorkspaceJoinRequestsPanel({
  accessToken,
  workspaceId,
  onDataChanged,
  embedded = false,
}) {
  const [loadState, setLoadState] = useState({
    key: null,
    requests: [],
    pagination: null,
    error: "",
  });
  const [page, setPage] = useState(1);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [rejectionReasons, setRejectionReasons] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const requestKey = `${workspaceId}:${page}:${reloadVersion}`;
  const isLoading = loadState.key !== requestKey;
  const requests =
    loadState.key === requestKey ? loadState.requests : [];
  const pagination =
    loadState.key === requestKey ? loadState.pagination : null;
  const error =
    actionError ||
    (loadState.key === requestKey ? loadState.error : "");

  useEffect(() => {
    let active = true;

    getWorkspaceJoinRequests(accessToken, workspaceId, page)
      .then((data) => {
        if (active) {
          setLoadState({
            key: requestKey,
            requests: data.requests,
            pagination: data.pagination,
            error: "",
          });
        }
      })
      .catch((requestError) => {
        if (active) {
          setLoadState({
            key: requestKey,
            requests: [],
            pagination: null,
            error: requestError.message,
          });
        }
      })

    return () => {
      active = false;
    };
  }, [accessToken, page, reloadVersion, requestKey, workspaceId]);

  const handleReview = async (request, action) => {
    const description =
      action === "APPROVE"
        ? `Approve ${request.user?.name || "this join request"}?`
        : action === "CANCEL"
          ? `Cancel the pending request for ${request.user?.name || "this user"}?`
          : `Reject ${request.user?.name || "this join request"}?`;
    if (!window.confirm(description)) {
      return;
    }

    setActionError("");
    setNotice("");
    setIsSaving(true);
    try {
      if (action === "CANCEL") {
        await cancelWorkspaceJoinRequest(accessToken, workspaceId, request.id);
      } else {
        await reviewWorkspaceJoinRequest(accessToken, workspaceId, request.id, {
          action,
          ...(action === "REJECT"
            ? { rejectionReason: rejectionReasons[request.id] || undefined }
            : {}),
        });
      }

      setNotice(
        action === "APPROVE"
          ? "Join request approved; the requester is now a workspace member."
          : action === "REJECT"
            ? "Join request rejected."
            : "Join request cancelled.",
      );
      if (requests.length === 1 && page > 1) {
        setPage((currentPage) => currentPage - 1);
      } else {
        setReloadVersion((version) => version + 1);
      }
      await onDataChanged?.();
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      aria-labelledby="pending-join-requests-heading"
      className={`pending-join-requests${embedded ? " is-embedded" : ""}`}
    >
      <div className="workspace-panel-heading">
        <div>
          <p className="eyebrow">WORKSPACE ADMINISTRATION</p>
          <h2 id="pending-join-requests-heading">
            Pending join requests
            {pagination && (
              <span aria-live="polite" className="pending-count">
                {pagination.total}
              </span>
            )}
          </h2>
        </div>
      </div>
      {notice && (
        <p className="form-success" role="status">
          {notice}
        </p>
      )}
      {error && (
        <div className="pending-request-error">
          <p className="form-error" role="alert">{error}</p>
          <button
            className="button button-quiet button-small"
            onClick={() => setReloadVersion((version) => version + 1)}
            type="button"
          >
            Try again
          </button>
        </div>
      )}
      {isLoading ? (
        <p aria-live="polite" className="workspace-loading">
          Loading pending requests…
        </p>
      ) : error ? null : requests.length === 0 ? (
        <div className="pending-requests-empty">
          <strong>No pending requests</strong>
          <p>New requests to join this workspace will appear here.</p>
        </div>
      ) : (
        <ul className="onboarding-request-list">
          {requests.map((request) => (
            <li className="onboarding-review-row" key={request.id}>
              <div className="onboarding-review-person">
                <strong>{request.user?.name || "SprintSync user"}</strong>
                <span>{request.user?.email}</span>
                <span>
                  Requested {formatDate(request.createdAt)}
                  {request.employeeId ? ` · ${request.employeeId}` : ""}
                </span>
                <label className="rejection-reason-input">
                  Rejection reason <span className="optional-label">Optional</span>
                  <input
                    maxLength={500}
                    onChange={(event) =>
                      setRejectionReasons({
                        ...rejectionReasons,
                        [request.id]: event.target.value,
                      })
                    }
                    value={rejectionReasons[request.id] || ""}
                  />
                </label>
              </div>
              <div className="member-actions">
                <button
                  className="button button-primary button-small"
                  disabled={isSaving}
                  onClick={() => handleReview(request, "APPROVE")}
                  type="button"
                >
                  Approve
                </button>
                <button
                  className="button button-danger button-small"
                  disabled={isSaving}
                  onClick={() => handleReview(request, "REJECT")}
                  type="button"
                >
                  Reject
                </button>
                <button
                  className="button button-quiet button-small"
                  disabled={isSaving}
                  onClick={() => handleReview(request, "CANCEL")}
                  type="button"
                >
                  Cancel request
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {pagination && pagination.totalPages > 1 && (
        <div className="member-pagination">
          <button
            className="button button-quiet button-small"
            disabled={page <= 1 || isLoading}
            onClick={() => setPage((currentPage) => currentPage - 1)}
            type="button"
          >
            Previous
          </button>
          <span>
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <button
            className="button button-quiet button-small"
            disabled={page >= pagination.totalPages || isLoading}
            onClick={() => setPage((currentPage) => currentPage + 1)}
            type="button"
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}

export default WorkspaceJoinRequestsPanel;
