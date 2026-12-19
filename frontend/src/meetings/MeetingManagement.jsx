import { useCallback, useEffect, useMemo, useState } from "react";
import {
  cancelMeeting,
  completeMeeting,
  createMeeting,
  getMeeting,
  getMeetingUpdates,
  getMyMeetingUpdate,
  getProjectMeetings,
  submitMeetingUpdate,
  updateMeeting,
  updateMyMeetingUpdate,
} from "./meetingApi.js";

const MEETING_STATUSES = ["SCHEDULED", "COMPLETED", "CANCELLED"];
const PAGE_LIMIT = 100;
const emptyMeetingForm = () => ({
  title: "",
  description: "",
  scheduledAt: "",
});
const emptyStandupForm = () => ({
  yesterday: "",
  today: "",
  blockers: "",
});

const formatLabel = (value) => value.replaceAll("_", " ");
const formatDate = (value) =>
  value
    ? new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value))
    : "—";
const toLocalDateTime = (value) => {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  return new Date(
    date.getTime() - date.getTimezoneOffset() * 60_000,
  )
    .toISOString()
    .slice(0, 16);
};

function MeetingForm({ form, onChange, onSubmit, onCancel, isSaving, label }) {
  return (
    <form className="meeting-form" onSubmit={onSubmit}>
      <label>
        Meeting title
        <input
          maxLength={200}
          onChange={(event) => onChange("title", event.target.value)}
          required
          value={form.title}
        />
      </label>
      <label>
        Description
        <textarea
          maxLength={5000}
          onChange={(event) => onChange("description", event.target.value)}
          rows={3}
          value={form.description}
        />
      </label>
      <label>
        Scheduled date and time
        <input
          onChange={(event) => onChange("scheduledAt", event.target.value)}
          required
          type="datetime-local"
          value={form.scheduledAt}
        />
      </label>
      <div className="meeting-actions">
        {onCancel && (
          <button
            className="button button-quiet"
            disabled={isSaving}
            onClick={onCancel}
            type="button"
          >
            Cancel
          </button>
        )}
        <button
          className="button button-primary"
          disabled={
            isSaving ||
            !form.title.trim() ||
            !form.scheduledAt ||
            Number.isNaN(new Date(form.scheduledAt).getTime())
          }
          type="submit"
        >
          {isSaving ? "Saving…" : label}
        </button>
      </div>
    </form>
  );
}

function StandupForm({
  form,
  onChange,
  onSubmit,
  isSaving,
  isEditing,
}) {
  return (
    <form className="meeting-standup-form" onSubmit={onSubmit}>
      <label>
        What did I do yesterday?
        <textarea
          maxLength={5000}
          onChange={(event) => onChange("yesterday", event.target.value)}
          required
          rows={3}
          value={form.yesterday}
        />
      </label>
      <label>
        What will I do today?
        <textarea
          maxLength={5000}
          onChange={(event) => onChange("today", event.target.value)}
          required
          rows={3}
          value={form.today}
        />
      </label>
      <label>
        What blockers am I facing?
        <textarea
          maxLength={5000}
          onChange={(event) => onChange("blockers", event.target.value)}
          rows={3}
          value={form.blockers}
        />
      </label>
      <button
        className="button button-primary"
        disabled={isSaving || !form.yesterday.trim() || !form.today.trim()}
        type="submit"
      >
        {isSaving
          ? "Saving…"
          : isEditing
            ? "Update my standup"
            : "Submit my standup"}
      </button>
    </form>
  );
}

function MeetingManagement({
  accessToken,
  projectId,
  permissions,
  readOnly,
}) {
  const [meetings, setMeetings] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedMeetingId, setSelectedMeetingId] = useState("");
  const [meetingDetails, setMeetingDetails] = useState(null);
  const [myUpdate, setMyUpdate] = useState(null);
  const [myUpdateStatus, setMyUpdateStatus] = useState("NOT_SUBMITTED");
  const [teamUpdates, setTeamUpdates] = useState([]);
  const [memberStatuses, setMemberStatuses] = useState([]);
  const [updatesPagination, setUpdatesPagination] = useState(null);
  const [updatePage, setUpdatePage] = useState(1);
  const [createForm, setCreateForm] = useState(emptyMeetingForm);
  const [editForm, setEditForm] = useState(emptyMeetingForm);
  const [standupForm, setStandupForm] = useState(emptyStandupForm);
  const [isLoading, setIsLoading] = useState(true);
  const [isDetailLoading, setIsDetailLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const canManage = permissions.canManageMeetings && !readOnly;
  const canViewUpdates = permissions.canViewMeetingUpdates;
  const selectedMeeting = meetings.find(
    (meeting) => meeting.id === selectedMeetingId,
  );

  const loadMeetings = useCallback(async () => {
    const firstPage = await getProjectMeetings(accessToken, projectId, {
      page: 1,
      limit: PAGE_LIMIT,
    });
    const remaining = await Promise.all(
      Array.from(
        { length: Math.max(0, firstPage.pagination.totalPages - 1) },
        (_, index) =>
          getProjectMeetings(accessToken, projectId, {
            page: index + 2,
            limit: PAGE_LIMIT,
          }),
      ),
    );
    return [
      ...firstPage.meetings,
      ...remaining.flatMap((page) => page.meetings),
    ];
  }, [accessToken, projectId]);

  const loadMeetingDetails = useCallback(
    async (meetingId, page = 1) => {
      const [details, currentUpdate, teamData] = await Promise.all([
        getMeeting(accessToken, meetingId),
        getMyMeetingUpdate(accessToken, meetingId),
        canViewUpdates
          ? getMeetingUpdates(accessToken, meetingId, {
              page,
              limit: PAGE_LIMIT,
            })
          : Promise.resolve(null),
      ]);
      return { details, currentUpdate, teamData };
    },
    [accessToken, canViewUpdates],
  );

  const visibleMeetings = useMemo(
    () =>
      statusFilter
        ? meetings.filter((meeting) => meeting.status === statusFilter)
        : meetings,
    [meetings, statusFilter],
  );
  const meeting = meetingDetails?.meeting;
  const canSubmit = meeting?.status === "SCHEDULED" && !readOnly;

  useEffect(() => {
    let active = true;
    loadMeetings()
      .then((result) => {
        if (active) {
          setMeetings(result);
          setSelectedMeetingId((current) =>
            result.some((item) => item.id === current)
              ? current
              : result[0]?.id ?? "",
          );
          setError("");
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
  }, [loadMeetings]);

  useEffect(() => {
    let active = true;
    if (!selectedMeetingId) {
      return () => {
        active = false;
      };
    }
    loadMeetingDetails(selectedMeetingId, updatePage)
      .then(({ details, currentUpdate, teamData }) => {
        if (active) {
          setMeetingDetails(details);
          setMyUpdate(currentUpdate.update);
          setMyUpdateStatus(currentUpdate.submissionStatus);
          setStandupForm(
            currentUpdate.update
              ? {
                  yesterday: currentUpdate.update.yesterday,
                  today: currentUpdate.update.today,
                  blockers: currentUpdate.update.blockers ?? "",
                }
              : emptyStandupForm(),
          );
          setTeamUpdates(teamData?.updates ?? []);
          setMemberStatuses(teamData?.memberStatuses ?? []);
          setUpdatesPagination(teamData?.pagination ?? null);
          setError("");
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.message);
          setMeetingDetails(null);
          setMyUpdate(null);
          setTeamUpdates([]);
          setMemberStatuses([]);
        }
      })
      .finally(() => {
        if (active) {
          setIsDetailLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [loadMeetingDetails, selectedMeetingId, updatePage]);

  const refreshMeetingDetails = async () => {
    if (!selectedMeetingId) {
      return;
    }
    setIsDetailLoading(true);
    try {
      const { details, currentUpdate, teamData } = await loadMeetingDetails(
        selectedMeetingId,
        updatePage,
      );
      setMeetingDetails(details);
      setMyUpdate(currentUpdate.update);
      setMyUpdateStatus(currentUpdate.submissionStatus);
      setStandupForm(
        currentUpdate.update
          ? {
              yesterday: currentUpdate.update.yesterday,
              today: currentUpdate.update.today,
              blockers: currentUpdate.update.blockers ?? "",
            }
          : emptyStandupForm(),
      );
      setTeamUpdates(teamData?.updates ?? []);
      setMemberStatuses(teamData?.memberStatuses ?? []);
      setUpdatesPagination(teamData?.pagination ?? null);
    } finally {
      setIsDetailLoading(false);
    }
  };

  const resetMessages = () => {
    setError("");
    setNotice("");
  };

  const handleCreateMeeting = async (event) => {
    event.preventDefault();
    resetMessages();
    setIsSaving(true);
    setIsDetailLoading(true);
    try {
      const created = await createMeeting(accessToken, projectId, {
        ...createForm,
        scheduledAt: new Date(createForm.scheduledAt).toISOString(),
      });
      const updatedMeetings = await loadMeetings();
      setMeetings(updatedMeetings);
      setSelectedMeetingId(created.meeting.id);
      setUpdatePage(1);
      setIsCreating(false);
      setCreateForm(emptyMeetingForm());
      setNotice("Meeting scheduled.");
    } catch (requestError) {
      setError(requestError.message);
      setIsDetailLoading(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditMeeting = async (event) => {
    event.preventDefault();
    if (!meeting) {
      return;
    }
    resetMessages();
    setIsSaving(true);
    setIsDetailLoading(true);
    try {
      await updateMeeting(accessToken, meeting.id, {
        ...editForm,
        scheduledAt: new Date(editForm.scheduledAt).toISOString(),
      });
      setMeetings(await loadMeetings());
      await refreshMeetingDetails();
      setIsEditing(false);
      setNotice("Meeting details saved.");
    } catch (requestError) {
      setError(requestError.message);
      setIsDetailLoading(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleMeetingAction = async (action, confirmation) => {
    if (!meeting || !window.confirm(confirmation)) {
      return;
    }
    resetMessages();
    setIsSaving(true);
    setIsDetailLoading(true);
    try {
      const result = await action(accessToken, meeting.id);
      setMeetings(await loadMeetings());
      await refreshMeetingDetails();
      setNotice(
        result.meeting.status === "COMPLETED"
          ? "Meeting completed. Standup updates are now read-only."
          : "Meeting cancelled. Standup updates are now read-only.",
      );
    } catch (requestError) {
      setError(requestError.message);
      setIsDetailLoading(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleStandupSubmit = async (event) => {
    event.preventDefault();
    if (!meeting) {
      return;
    }
    resetMessages();
    setIsSaving(true);
    setIsDetailLoading(true);
    try {
      const result = myUpdate
        ? await updateMyMeetingUpdate(
            accessToken,
            meeting.id,
            standupForm,
          )
        : await submitMeetingUpdate(accessToken, meeting.id, standupForm);
      setMeetings(await loadMeetings());
      await refreshMeetingDetails();
      setNotice(
        result.submissionStatus === "SUBMITTED"
          ? "Your standup update is saved."
          : "Your standup update was submitted.",
      );
    } catch (requestError) {
      setError(requestError.message);
      setIsDetailLoading(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSelectMeeting = (meetingId) => {
    setSelectedMeetingId(meetingId);
    setUpdatePage(1);
    setIsEditing(false);
    setIsDetailLoading(true);
    resetMessages();
  };

  const updateMeetingFormField = (field, value) =>
    setCreateForm((current) => ({ ...current, [field]: value }));
  const updateEditFormField = (field, value) =>
    setEditForm((current) => ({ ...current, [field]: value }));
  const updateStandupFormField = (field, value) =>
    setStandupForm((current) => ({ ...current, [field]: value }));

  return (
    <section
      aria-labelledby="meeting-management-heading"
      className="workspace-panel meeting-management"
    >
      <div className="workspace-panel-heading">
        <div>
          <p className="eyebrow">PROJECT COLLABORATION</p>
          <h2 id="meeting-management-heading">Meetings and standups</h2>
        </div>
        {canManage && (
          <button
            className="button button-primary"
            onClick={() => {
              resetMessages();
              setIsCreating((current) => !current);
              setCreateForm(emptyMeetingForm());
            }}
            type="button"
          >
            {isCreating ? "Close form" : "Schedule meeting"}
          </button>
        )}
      </div>
      {notice && <p className="form-success" role="status">{notice}</p>}
      {error && <p className="form-error workspace-alert" role="alert">{error}</p>}

      {isCreating && canManage && (
        <div className="meeting-form-panel">
          <h3>Schedule a meeting</h3>
          <MeetingForm
            form={createForm}
            isSaving={isSaving}
            label="Create meeting"
            onChange={updateMeetingFormField}
            onSubmit={handleCreateMeeting}
          />
        </div>
      )}

      <div className="meeting-overview-toolbar">
        <label>
          Filter by status
          <select
            onChange={(event) => {
              const nextStatus = event.target.value;
              const nextVisible = nextStatus
                ? meetings.filter((item) => item.status === nextStatus)
                : meetings;
              setStatusFilter(nextStatus);
              if (!nextVisible.some((item) => item.id === selectedMeetingId)) {
                handleSelectMeeting(nextVisible[0]?.id ?? "");
              }
            }}
            value={statusFilter}
          >
            <option value="">All statuses</option>
            {MEETING_STATUSES.map((status) => (
              <option key={status} value={status}>{formatLabel(status)}</option>
            ))}
          </select>
        </label>
        {visibleMeetings.length > 0 && (
          <label>
            Selected meeting
            <select
              onChange={(event) => handleSelectMeeting(event.target.value)}
              value={selectedMeetingId}
            >
              {visibleMeetings.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title} · {formatLabel(item.status)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {isLoading ? (
        <p className="workspace-panel-copy">Loading meetings…</p>
      ) : visibleMeetings.length === 0 ? (
        <div className="task-empty-state">
          <h3>{statusFilter ? "No meetings match this status" : "No meetings scheduled"}</h3>
          <p className="workspace-panel-copy">
            {canManage
              ? "Schedule a project meeting to begin collecting standup updates."
              : "No project meetings have been scheduled."}
          </p>
        </div>
      ) : (
        <>
          <div className="meeting-list">
            {visibleMeetings.map((item) => (
              <button
                aria-pressed={selectedMeetingId === item.id}
                className={`meeting-card${selectedMeetingId === item.id ? " is-selected" : ""}`}
                key={item.id}
                onClick={() => handleSelectMeeting(item.id)}
                type="button"
              >
                <span className={`meeting-status status-${item.status.toLowerCase()}`}>
                  {formatLabel(item.status)}
                </span>
                <strong>{item.title}</strong>
                <span>{formatDate(item.scheduledAt)}</span>
                <span>{item.description || "No meeting description"}</span>
                <span className="meeting-my-status">
                  My update: {formatLabel(item.myUpdateStatus)}
                </span>
              </button>
            ))}
          </div>

          {selectedMeeting && (
            <div className="meeting-detail">
              {isDetailLoading ? (
                <p className="workspace-panel-copy">Loading meeting details…</p>
              ) : meeting ? (
                <>
                  <div className="meeting-detail-heading">
                    <div>
                      <p className="eyebrow">{formatLabel(meeting.status)} MEETING</p>
                      <h3>{meeting.title}</h3>
                      <p>{meeting.description || "No description provided."}</p>
                      <p className="meeting-scheduled-date">
                        Scheduled {formatDate(meeting.scheduledAt)}
                      </p>
                      <span className={`meeting-status status-${meeting.status.toLowerCase()}`}>
                        {formatLabel(meeting.status)}
                      </span>
                    </div>
                    {canManage && meeting.status === "SCHEDULED" && (
                      <div className="meeting-actions">
                        <button
                          className="button button-quiet"
                          onClick={() => {
                            setEditForm({
                              title: meeting.title,
                              description: meeting.description ?? "",
                              scheduledAt: toLocalDateTime(meeting.scheduledAt),
                            });
                            setIsEditing((current) => !current);
                            resetMessages();
                          }}
                          type="button"
                        >
                          {isEditing ? "Close edit" : "Edit meeting"}
                        </button>
                        <button
                          className="button button-primary"
                          disabled={isSaving}
                          onClick={() =>
                            handleMeetingAction(
                              completeMeeting,
                              "Complete this meeting? Existing standup updates will become read-only.",
                            )
                          }
                          type="button"
                        >
                          Complete
                        </button>
                        <button
                          className="button button-danger"
                          disabled={isSaving}
                          onClick={() =>
                            handleMeetingAction(
                              cancelMeeting,
                              "Cancel this meeting? Standup updates will be disabled.",
                            )
                          }
                          type="button"
                        >
                          Cancel meeting
                        </button>
                      </div>
                    )}
                  </div>

                  {isEditing && canManage && meeting.status === "SCHEDULED" && (
                    <div className="meeting-form-panel">
                      <MeetingForm
                        form={editForm}
                        isSaving={isSaving}
                        label="Save meeting"
                        onCancel={() => setIsEditing(false)}
                        onChange={updateEditFormField}
                        onSubmit={handleEditMeeting}
                      />
                    </div>
                  )}

                  <div className="meeting-my-update">
                    <div className="meeting-subsection-heading">
                      <div>
                        <p className="eyebrow">MY STANDUP</p>
                        <h4>My update</h4>
                      </div>
                      <span className={`meeting-submission-badge ${myUpdateStatus.toLowerCase()}`}>
                        {formatLabel(myUpdateStatus)}
                      </span>
                    </div>
                    {canSubmit ? (
                      <StandupForm
                        form={standupForm}
                        isEditing={Boolean(myUpdate)}
                        isSaving={isSaving}
                        onChange={updateStandupFormField}
                        onSubmit={handleStandupSubmit}
                      />
                    ) : myUpdate ? (
                      <dl className="meeting-update-content">
                        <div>
                          <dt>Yesterday</dt>
                          <dd>{myUpdate.yesterday}</dd>
                        </div>
                        <div>
                          <dt>Today</dt>
                          <dd>{myUpdate.today}</dd>
                        </div>
                        <div>
                          <dt>Blockers</dt>
                          <dd>{myUpdate.blockers || "None reported"}</dd>
                        </div>
                      </dl>
                    ) : (
                      <p className="workspace-panel-copy">
                        {meeting.status === "CANCELLED"
                          ? "This meeting was cancelled; standup submissions are disabled."
                          : meeting.status === "COMPLETED"
                            ? "This meeting is complete; late standup submissions are not accepted."
                            : "Your standup update has not been submitted."}
                      </p>
                    )}
                    {canSubmit && myUpdate && (
                      <p className="meeting-update-meta">
                        Submitted {formatDate(myUpdate.createdAt)} · Last updated{" "}
                        {formatDate(myUpdate.updatedAt)}
                      </p>
                    )}
                  </div>

                  {canViewUpdates && (
                    <div className="meeting-team-updates">
                      <div className="meeting-subsection-heading">
                        <div>
                          <p className="eyebrow">TEAM STANDUPS</p>
                          <h4>Member submissions</h4>
                        </div>
                        <span className="member-count">
                          {memberStatuses.filter((item) => item.submitted).length} of{" "}
                          {memberStatuses.length} submitted
                        </span>
                      </div>
                      {memberStatuses.length > 0 ? (
                        <ul className="meeting-member-statuses">
                          {memberStatuses.map((item) => (
                            <li key={item.user.id}>
                              <span>{item.user.name}</span>
                              <span className={`meeting-submission-badge ${item.submitted ? "submitted" : "not-submitted"}`}>
                                {item.submitted ? "Submitted" : "Not submitted"}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="workspace-panel-copy">
                          No active project members are available for this meeting.
                        </p>
                      )}
                      {teamUpdates.length > 0 ? (
                        <div className="meeting-update-list">
                          {teamUpdates.map((item) => (
                            <article className="meeting-update-card" key={item.id}>
                              <div className="meeting-update-card-heading">
                                <strong>{item.user?.name ?? "Unavailable member"}</strong>
                                <span>{formatDate(item.createdAt)}</span>
                              </div>
                              <dl className="meeting-update-content">
                                <div><dt>Yesterday</dt><dd>{item.yesterday}</dd></div>
                                <div><dt>Today</dt><dd>{item.today}</dd></div>
                                <div><dt>Blockers</dt><dd>{item.blockers || "None reported"}</dd></div>
                              </dl>
                            </article>
                          ))}
                        </div>
                      ) : (
                        <p className="workspace-panel-copy">
                          No standup updates have been submitted for this meeting.
                        </p>
                      )}
                      {updatesPagination?.totalPages > 1 && (
                        <div className="member-pagination">
                          <button
                            className="button button-quiet button-small"
                            disabled={updatePage <= 1 || isDetailLoading}
                            onClick={() => {
                              setIsDetailLoading(true);
                              setUpdatePage((page) => page - 1);
                            }}
                            type="button"
                          >
                            Previous
                          </button>
                          <span>
                            Page {updatePage} of {updatesPagination.totalPages}
                          </span>
                          <button
                            className="button button-quiet button-small"
                            disabled={
                              updatePage >= updatesPagination.totalPages ||
                              isDetailLoading
                            }
                            onClick={() => {
                              setIsDetailLoading(true);
                              setUpdatePage((page) => page + 1);
                            }}
                            type="button"
                          >
                            Next
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : null}
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default MeetingManagement;
