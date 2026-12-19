import { useCallback, useEffect, useMemo, useState } from "react";
import { getProjectTasks, updateTaskStatus } from "../tasks/taskApi.js";
import {
  addSprintTasks,
  cancelSprint,
  completeSprint,
  createSprint,
  getProjectSprints,
  getSprint,
  getSprintTasks,
  moveSprintTasks,
  removeSprintTasks,
  startSprint,
  updateSprint,
} from "./sprintApi.js";

const STATUSES = ["PLANNED", "ACTIVE", "COMPLETED", "CANCELLED"];
const TASK_STATUSES = ["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"];
const PAGE_LIMIT = 100;

const emptySprintForm = () => ({
  name: "",
  goal: "",
  startDate: "",
  endDate: "",
});

const toSprintForm = (sprint) => ({
  name: sprint.name,
  goal: sprint.goal ?? "",
  startDate: sprint.startDate.slice(0, 10),
  endDate: sprint.endDate.slice(0, 10),
});

const formatLabel = (value) => value.replaceAll("_", " ");
const formatDate = (value) =>
  value
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
        new Date(value),
      )
    : "—";

function SprintForm({ form, onChange, onSubmit, onCancel, isSaving, label }) {
  return (
    <form className="sprint-form" onSubmit={onSubmit}>
      <label>
        Sprint name
        <input
          maxLength={100}
          onChange={(event) => onChange("name", event.target.value)}
          required
          value={form.name}
        />
      </label>
      <label>
        Sprint goal
        <textarea
          maxLength={2000}
          onChange={(event) => onChange("goal", event.target.value)}
          rows={3}
          value={form.goal}
        />
      </label>
      <div className="sprint-form-dates">
        <label>
          Start date
          <input
            onChange={(event) => onChange("startDate", event.target.value)}
            required
            type="date"
            value={form.startDate}
          />
        </label>
        <label>
          End date
          <input
            onChange={(event) => onChange("endDate", event.target.value)}
            required
            type="date"
            value={form.endDate}
          />
        </label>
      </div>
      <div className="sprint-actions">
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
            !form.name.trim() ||
            !form.startDate ||
            !form.endDate ||
            form.endDate <= form.startDate
          }
          type="submit"
        >
          {isSaving ? "Saving…" : label}
        </button>
      </div>
    </form>
  );
}

function ProgressSummary({ progress }) {
  if (!progress) {
    return null;
  }
  return (
    <dl className="sprint-progress">
      <div><dt>Total tasks</dt><dd>{progress.totalTasks}</dd></div>
      <div><dt>Completed tasks</dt><dd>{progress.completedTasks}</dd></div>
      <div><dt>Incomplete tasks</dt><dd>{progress.incompleteTasks}</dd></div>
      <div><dt>Total points</dt><dd>{progress.totalStoryPoints}</dd></div>
      <div><dt>Completed points</dt><dd>{progress.completedStoryPoints}</dd></div>
      <div><dt>Remaining points</dt><dd>{progress.remainingStoryPoints}</dd></div>
    </dl>
  );
}

function SprintManagement({
  accessToken,
  projectId,
  permissions,
  readOnly,
}) {
  const [sprints, setSprints] = useState([]);
  const [selectedSprintId, setSelectedSprintId] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sprintDetail, setSprintDetail] = useState(null);
  const [sprintTasks, setSprintTasks] = useState([]);
  const [taskPagination, setTaskPagination] = useState(null);
  const [taskPage, setTaskPage] = useState(1);
  const [backlog, setBacklog] = useState([]);
  const [backlogPagination, setBacklogPagination] = useState(null);
  const [backlogPage, setBacklogPage] = useState(1);
  const [selectedBacklogTaskIds, setSelectedBacklogTaskIds] = useState([]);
  const [selectedSprintTaskIds, setSelectedSprintTaskIds] = useState([]);
  const [taskStatusDrafts, setTaskStatusDrafts] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [isDetailLoading, setIsDetailLoading] = useState(true);
  const [isBacklogLoading, setIsBacklogLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [createForm, setCreateForm] = useState(emptySprintForm);
  const [editForm, setEditForm] = useState(emptySprintForm);
  const [targetSprintId, setTargetSprintId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadSprints = useCallback(async () => {
    const firstPage = await getProjectSprints(accessToken, projectId, {
      page: 1,
      limit: PAGE_LIMIT,
    });
    const remaining = await Promise.all(
      Array.from(
        { length: Math.max(0, firstPage.pagination.totalPages - 1) },
        (_, index) =>
          getProjectSprints(accessToken, projectId, {
            page: index + 2,
            limit: PAGE_LIMIT,
          }),
      ),
    );
    return [
      ...firstPage.sprints,
      ...remaining.flatMap((page) => page.sprints),
    ];
  }, [accessToken, projectId]);

  const loadSelectedSprint = useCallback(
    async (sprintId, page = 1) => {
      const [detail, tasks] = await Promise.all([
        getSprint(accessToken, sprintId),
        getSprintTasks(accessToken, sprintId, {
          page,
          limit: PAGE_LIMIT,
        }),
      ]);
      return { detail, tasks };
    },
    [accessToken],
  );

  const visibleSprints = useMemo(
    () =>
      statusFilter
        ? sprints.filter((sprint) => sprint.status === statusFilter)
        : sprints,
    [sprints, statusFilter],
  );
  const selectedSprint = sprints.find(
    (sprint) => sprint.id === selectedSprintId,
  );
  const canManage = permissions.canManageSprints && !readOnly;
  const canControl = permissions.canControlSprintLifecycle && !readOnly;

  useEffect(() => {
    let active = true;
    loadSprints()
      .then((result) => {
        if (active) {
          setSprints(result);
          setSelectedSprintId((current) =>
            result.some((sprint) => sprint.id === current)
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
  }, [loadSprints]);

  useEffect(() => {
    let active = true;
    if (!selectedSprintId) {
      return () => {
        active = false;
      };
    }
    loadSelectedSprint(selectedSprintId, taskPage)
      .then(({ detail, tasks }) => {
        if (active) {
          setSprintDetail(detail);
          setSprintTasks(tasks.tasks);
          setTaskPagination(tasks.pagination);
          setTaskStatusDrafts(
            Object.fromEntries(
              tasks.tasks.map((task) => [task.id, task.status]),
            ),
          );
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.message);
          setSprintDetail(null);
          setSprintTasks([]);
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
  }, [loadSelectedSprint, selectedSprintId, taskPage]);

  useEffect(() => {
    let active = true;
    if (!selectedSprint || selectedSprint.status !== "PLANNED" || !canManage) {
      return () => {
        active = false;
      };
    }
    getProjectTasks(accessToken, projectId, {
      page: backlogPage,
      limit: PAGE_LIMIT,
    })
      .then((result) => {
        if (active) {
          setBacklog(result.tasks);
          setBacklogPagination(result.pagination);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.message);
        }
      })
      .finally(() => {
        if (active) {
          setIsBacklogLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [
    accessToken,
    backlogPage,
    canManage,
    projectId,
    selectedSprint,
  ]);

  const refreshSelected = async () => {
    if (!selectedSprintId) {
      return;
    }
    setIsDetailLoading(true);
    try {
      const { detail, tasks } = await loadSelectedSprint(
        selectedSprintId,
        taskPage,
      );
      setSprintDetail(detail);
      setSprintTasks(tasks.tasks);
      setTaskPagination(tasks.pagination);
      setTaskStatusDrafts(
        Object.fromEntries(tasks.tasks.map((task) => [task.id, task.status])),
      );
    } finally {
      setIsDetailLoading(false);
    }
  };

  const resetMessages = () => {
    setError("");
    setNotice("");
  };

  const handleCreate = async (event) => {
    event.preventDefault();
    resetMessages();
    setIsSaving(true);
    setIsDetailLoading(true);
    setIsBacklogLoading(true);
    try {
      const result = await createSprint(accessToken, projectId, createForm);
      const updatedSprints = await loadSprints();
      setSprints(updatedSprints);
      setSelectedSprintId(result.sprint.id);
      setTaskPage(1);
      setBacklogPage(1);
      setSelectedSprintTaskIds([]);
      setSelectedBacklogTaskIds([]);
      setIsCreating(false);
      setCreateForm(emptySprintForm());
      setNotice("Sprint created.");
    } catch (requestError) {
      setError(requestError.message);
      setIsDetailLoading(false);
      setIsBacklogLoading(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleEdit = async (event) => {
    event.preventDefault();
    if (!selectedSprint) {
      return;
    }
    resetMessages();
    setIsSaving(true);
    setIsDetailLoading(true);
    try {
      await updateSprint(accessToken, selectedSprint.id, editForm);
      const updatedSprints = await loadSprints();
      setSprints(updatedSprints);
      await refreshSelected();
      setIsEditing(false);
      setNotice("Sprint details saved.");
    } catch (requestError) {
      setError(requestError.message);
      setIsDetailLoading(false);
      setIsBacklogLoading(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSprintAction = async (action, confirmation) => {
    if (!selectedSprint || (confirmation && !window.confirm(confirmation))) {
      return;
    }
    resetMessages();
    setIsSaving(true);
    setIsDetailLoading(true);
    setIsBacklogLoading(true);
    try {
      const result = await action(accessToken, selectedSprint.id);
      const updatedSprints = await loadSprints();
      setSprints(updatedSprints);
      await refreshSelected();
      if (result.progress) {
        setSprintDetail((current) => ({ ...current, progress: result.progress }));
      }
      if (result.returnedToBacklog) {
        setNotice(
          `${result.returnedToBacklog.count} task(s) returned to the Product Backlog.`,
        );
        setBacklogPage(1);
      } else {
        setNotice(
          result.sprint.status === "COMPLETED"
            ? "Sprint completed. Incomplete tasks remain in this sprint with their current status."
            : `${result.sprint.status === "ACTIVE" ? "Sprint started." : "Sprint cancelled."}`,
        );
      }
    } catch (requestError) {
      setError(requestError.message);
      setIsDetailLoading(false);
      setIsBacklogLoading(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddTasks = async () => {
    if (!selectedSprint || selectedBacklogTaskIds.length === 0) {
      return;
    }
    resetMessages();
    setIsSaving(true);
    setIsDetailLoading(true);
    setIsBacklogLoading(true);
    try {
      await addSprintTasks(
        accessToken,
        selectedSprint.id,
        selectedBacklogTaskIds,
      );
      setSelectedBacklogTaskIds([]);
      await Promise.all([refreshSelected(), loadSprints().then(setSprints)]);
      setBacklogPage(1);
      setNotice("Backlog tasks added to the sprint.");
    } catch (requestError) {
      setError(requestError.message);
      setIsDetailLoading(false);
      setIsBacklogLoading(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveTasks = async () => {
    if (!selectedSprint || selectedSprintTaskIds.length === 0) {
      return;
    }
    resetMessages();
    setIsSaving(true);
    setIsDetailLoading(true);
    setIsBacklogLoading(true);
    try {
      await removeSprintTasks(
        accessToken,
        selectedSprint.id,
        selectedSprintTaskIds,
      );
      setSelectedSprintTaskIds([]);
      await Promise.all([refreshSelected(), loadSprints().then(setSprints)]);
      setBacklogPage(1);
      setNotice("Selected tasks returned to the Product Backlog.");
    } catch (requestError) {
      setError(requestError.message);
      setIsDetailLoading(false);
      setIsBacklogLoading(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleMoveTasks = async () => {
    if (
      !selectedSprint ||
      !targetSprintId ||
      selectedSprintTaskIds.length === 0
    ) {
      return;
    }
    resetMessages();
    setIsSaving(true);
    setIsDetailLoading(true);
    try {
      await moveSprintTasks(
        accessToken,
        targetSprintId,
        selectedSprint.id,
        selectedSprintTaskIds,
      );
      setSelectedSprintTaskIds([]);
      setTargetSprintId("");
      await Promise.all([refreshSelected(), loadSprints().then(setSprints)]);
      setNotice("Selected tasks moved to the planned sprint.");
    } catch (requestError) {
      setError(requestError.message);
      setIsDetailLoading(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTaskStatus = async (task) => {
    const status = taskStatusDrafts[task.id];
    if (!status || status === task.status) {
      return;
    }
    resetMessages();
    setIsSaving(true);
    setIsDetailLoading(true);
    try {
      await updateTaskStatus(accessToken, task.id, status);
      await refreshSelected();
      setNotice(`${task.taskKey} status updated.`);
    } catch (requestError) {
      setError(requestError.message);
      setIsDetailLoading(false);
    } finally {
      setIsSaving(false);
    }
  };

  const toggleSelection = (taskId, selected, setSelected) => {
    setSelected((current) =>
      selected
        ? [...current, taskId]
        : current.filter((id) => id !== taskId),
    );
  };

  return (
    <section
      className="workspace-panel sprint-management"
      aria-labelledby="sprint-management-heading"
    >
      <div className="workspace-panel-heading">
        <div>
          <p className="eyebrow">SPRINT PLANNING</p>
          <h2 id="sprint-management-heading">Sprints</h2>
        </div>
        {canManage && (
          <button
            className="button button-primary"
            onClick={() => {
              resetMessages();
              setIsCreating((current) => !current);
              setCreateForm(emptySprintForm());
            }}
            type="button"
          >
            {isCreating ? "Close form" : "Create sprint"}
          </button>
        )}
      </div>
      {notice && <p className="form-success" role="status">{notice}</p>}
      {error && <p className="form-error workspace-alert" role="alert">{error}</p>}

      {isCreating && canManage && (
        <div className="sprint-form-panel">
          <h3>New planned sprint</h3>
          <SprintForm
            form={createForm}
            isSaving={isSaving}
            label="Create sprint"
            onChange={(field, value) =>
              setCreateForm((current) => ({ ...current, [field]: value }))
            }
            onSubmit={handleCreate}
          />
        </div>
      )}

      <div className="sprint-overview-toolbar">
        <label>
          Filter by status
          <select
            onChange={(event) => {
              const nextStatus = event.target.value;
              const nextVisibleSprints = nextStatus
                ? sprints.filter((sprint) => sprint.status === nextStatus)
                : sprints;
              const nextSelectedId = nextVisibleSprints.some(
                (sprint) => sprint.id === selectedSprintId,
              )
                ? selectedSprintId
                : nextVisibleSprints[0]?.id ?? "";
              setStatusFilter(nextStatus);
              if (nextSelectedId !== selectedSprintId) {
                setSelectedSprintId(nextSelectedId);
                setIsDetailLoading(true);
                setIsBacklogLoading(true);
              }
              setSelectedBacklogTaskIds([]);
              setSelectedSprintTaskIds([]);
            }}
            value={statusFilter}
          >
            <option value="">All statuses</option>
            {STATUSES.map((status) => (
              <option key={status} value={status}>{formatLabel(status)}</option>
            ))}
          </select>
        </label>
        {visibleSprints.length > 0 && (
          <label>
            Selected sprint
            <select
              onChange={(event) => {
                setSelectedSprintId(event.target.value);
                setTaskPage(1);
                setIsEditing(false);
                setSelectedBacklogTaskIds([]);
                setSelectedSprintTaskIds([]);
                setIsDetailLoading(true);
                setIsBacklogLoading(true);
                resetMessages();
              }}
              value={selectedSprintId}
            >
              {visibleSprints.map((sprint) => (
                <option key={sprint.id} value={sprint.id}>
                  {sprint.name} · {formatLabel(sprint.status)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {isLoading ? (
        <p className="workspace-panel-copy">Loading sprints…</p>
      ) : visibleSprints.length === 0 ? (
        <div className="task-empty-state">
          <h3>{statusFilter ? "No sprints match this status" : "No sprints yet"}</h3>
          <p className="workspace-panel-copy">
            {canManage
              ? "Create a planned sprint to begin planning project work."
              : "No sprints have been added to this project."}
          </p>
        </div>
      ) : (
        <>
          <div className="sprint-overview-list">
            {visibleSprints.map((sprint) => (
              <button
                aria-pressed={selectedSprintId === sprint.id}
                className={`sprint-overview-card${selectedSprintId === sprint.id ? " is-selected" : ""}`}
                key={sprint.id}
                onClick={() => {
                  setSelectedSprintId(sprint.id);
                  setTaskPage(1);
                  setIsEditing(false);
                  setSelectedBacklogTaskIds([]);
                  setSelectedSprintTaskIds([]);
                  setIsDetailLoading(true);
                  setIsBacklogLoading(true);
                }}
                type="button"
              >
                <span className={`sprint-status status-${sprint.status.toLowerCase()}`}>
                  {formatLabel(sprint.status)}
                </span>
                <strong>{sprint.name}</strong>
                <span>{formatDate(sprint.startDate)} – {formatDate(sprint.endDate)}</span>
                <span>{sprint.goal || "No sprint goal"}</span>
              </button>
            ))}
          </div>

          {selectedSprint && (
            <div className="sprint-detail">
              <div className="sprint-detail-heading">
                <div>
                  <p className="eyebrow">{formatLabel(selectedSprint.status)} SPRINT</p>
                  <h3>{selectedSprint.name}</h3>
                  <p>{selectedSprint.goal || "No sprint goal provided."}</p>
                  <p className="sprint-date-range">
                    {formatDate(selectedSprint.startDate)} – {formatDate(selectedSprint.endDate)}
                  </p>
                </div>
                <div className="sprint-actions">
                  {canManage && selectedSprint.status === "PLANNED" && (
                    <button
                      className="button button-quiet"
                      onClick={() => {
                        setEditForm(toSprintForm(selectedSprint));
                        setIsEditing((current) => !current);
                        resetMessages();
                      }}
                      type="button"
                    >
                      {isEditing ? "Close edit" : "Edit sprint"}
                    </button>
                  )}
                  {canControl && selectedSprint.status === "PLANNED" && (
                    <>
                      <button
                        className="button button-primary"
                        disabled={isSaving}
                        onClick={() => handleSprintAction(startSprint)}
                        type="button"
                      >
                        Start sprint
                      </button>
                      <button
                        className="button button-danger"
                        disabled={isSaving}
                        onClick={() =>
                          handleSprintAction(
                            cancelSprint,
                            "Cancel this planned sprint? Its tasks will return to the Product Backlog.",
                          )
                        }
                        type="button"
                      >
                        Cancel sprint
                      </button>
                    </>
                  )}
                  {canControl && selectedSprint.status === "ACTIVE" && (
                    <button
                      className="button button-primary"
                      disabled={isSaving}
                      onClick={() =>
                        handleSprintAction(
                          completeSprint,
                          "Complete this sprint? Incomplete tasks will remain in this completed sprint with their current status.",
                        )
                      }
                      type="button"
                    >
                      Complete sprint
                    </button>
                  )}
                </div>
              </div>

              {isEditing && canManage && selectedSprint.status === "PLANNED" && (
                <div className="sprint-form-panel">
                  <SprintForm
                    form={editForm}
                    isSaving={isSaving}
                    label="Save sprint"
                    onCancel={() => setIsEditing(false)}
                    onChange={(field, value) =>
                      setEditForm((current) => ({ ...current, [field]: value }))
                    }
                    onSubmit={handleEdit}
                  />
                </div>
              )}

              {(selectedSprint.status === "ACTIVE" ||
                selectedSprint.status === "COMPLETED") && (
                <div className="sprint-summary-panel">
                  <h4>
                    {selectedSprint.status === "COMPLETED"
                      ? "Sprint completion summary"
                      : "Sprint progress"}
                  </h4>
                  <ProgressSummary progress={sprintDetail?.progress} />
                  {selectedSprint.status === "ACTIVE" && (
                    <p className="workspace-panel-copy">
                      Tasks remain in the sprint when it is completed; incomplete tasks keep their status and sprint association.
                    </p>
                  )}
                </div>
              )}

              {isDetailLoading ? (
                <p className="workspace-panel-copy">Loading sprint tasks…</p>
              ) : (
                <>
                  {selectedSprint.status === "PLANNED" &&
                    canManage &&
                    sprintTasks.length > 0 && (
                      <div className="sprint-planning-actions">
                        <button
                          className="button button-quiet"
                          disabled={isSaving || selectedSprintTaskIds.length === 0}
                          onClick={handleRemoveTasks}
                          type="button"
                        >
                          Return selected to backlog
                        </button>
                        <label>
                          Move to planned sprint
                          <select
                            onChange={(event) => setTargetSprintId(event.target.value)}
                            value={targetSprintId}
                          >
                            <option value="">Choose sprint</option>
                            {sprints
                              .filter(
                                (sprint) =>
                                  sprint.status === "PLANNED" &&
                                  sprint.id !== selectedSprint.id,
                              )
                              .map((sprint) => (
                                <option key={sprint.id} value={sprint.id}>
                                  {sprint.name}
                                </option>
                              ))}
                          </select>
                        </label>
                        <button
                          className="button button-quiet"
                          disabled={
                            isSaving ||
                            !targetSprintId ||
                            selectedSprintTaskIds.length === 0
                          }
                          onClick={handleMoveTasks}
                          type="button"
                        >
                          Move selected tasks
                        </button>
                      </div>
                    )}
                  {sprintTasks.length === 0 ? (
                    <div className="task-empty-state">
                      <h4>
                        {selectedSprint.status === "CANCELLED"
                          ? "Sprint cancelled"
                          : "No tasks in this sprint"}
                      </h4>
                      <p className="workspace-panel-copy">
                        {selectedSprint.status === "PLANNED" && canManage
                          ? "Select backlog tasks below to plan this sprint."
                          : selectedSprint.status === "CANCELLED"
                            ? "Tasks were returned to the Product Backlog."
                            : "There are no sprint tasks to display."}
                      </p>
                    </div>
                  ) : (
                    <div className="task-table-wrap">
                      <table className="task-table sprint-task-table">
                        <thead>
                          <tr>
                            {selectedSprint.status === "PLANNED" && canManage && (
                              <th scope="col">Select</th>
                            )}
                            <th scope="col">Task</th>
                            <th scope="col">Type</th>
                            <th scope="col">Priority</th>
                            <th scope="col">Status</th>
                            <th scope="col">Points</th>
                            <th scope="col">Assignee</th>
                            {permissions.canUpdateTaskStatus && !readOnly && (
                              <th scope="col">Update status</th>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {sprintTasks.map((task) => (
                            <tr key={task.id}>
                              {selectedSprint.status === "PLANNED" && canManage && (
                                <td>
                                  <input
                                    aria-label={`Select ${task.taskKey}`}
                                    checked={selectedSprintTaskIds.includes(task.id)}
                                    onChange={(event) =>
                                      toggleSelection(
                                        task.id,
                                        event.target.checked,
                                        setSelectedSprintTaskIds,
                                      )
                                    }
                                    type="checkbox"
                                  />
                                </td>
                              )}
                              <td>
                                <span className="task-key">{task.taskKey}</span>
                                <strong className="sprint-task-title">{task.title}</strong>
                              </td>
                              <td>{formatLabel(task.type)}</td>
                              <td>{task.priority}</td>
                              <td>{formatLabel(task.status)}</td>
                              <td>{task.storyPoints ?? "—"}</td>
                              <td>{task.assignee?.name ?? "Unassigned"}</td>
                              {permissions.canUpdateTaskStatus && !readOnly && (
                                <td className="sprint-task-status-control">
                                  <select
                                    aria-label={`Status for ${task.taskKey}`}
                                    onChange={(event) =>
                                      setTaskStatusDrafts((current) => ({
                                        ...current,
                                        [task.id]: event.target.value,
                                      }))
                                    }
                                    value={taskStatusDrafts[task.id] ?? task.status}
                                  >
                                    {TASK_STATUSES.map((status) => (
                                      <option key={status} value={status}>
                                        {formatLabel(status)}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    className="button button-quiet button-small"
                                    disabled={
                                      isSaving ||
                                      taskStatusDrafts[task.id] === task.status
                                    }
                                    onClick={() => handleTaskStatus(task)}
                                    type="button"
                                  >
                                    Save
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {taskPagination?.totalPages > 1 && (
                    <div className="member-pagination">
                      <button
                        className="button button-quiet button-small"
                        disabled={taskPage <= 1 || isDetailLoading}
                        onClick={() => {
                          setIsDetailLoading(true);
                          setSelectedSprintTaskIds([]);
                          setTaskPage((page) => page - 1);
                        }}
                        type="button"
                      >
                        Previous
                      </button>
                      <span>
                        Page {taskPage} of {taskPagination.totalPages}
                      </span>
                      <button
                        className="button button-quiet button-small"
                        disabled={
                          taskPage >= taskPagination.totalPages || isDetailLoading
                        }
                        onClick={() => {
                          setIsDetailLoading(true);
                          setSelectedSprintTaskIds([]);
                          setTaskPage((page) => page + 1);
                        }}
                        type="button"
                      >
                        Next
                      </button>
                    </div>
                  )}
                </>
              )}

              {selectedSprint.status === "PLANNED" && canManage && (
                <div className="sprint-backlog-panel">
                  <div className="workspace-panel-heading">
                    <div>
                      <p className="eyebrow">PRODUCT BACKLOG</p>
                      <h4>Add backlog tasks</h4>
                    </div>
                    <button
                      className="button button-primary"
                      disabled={isSaving || selectedBacklogTaskIds.length === 0}
                      onClick={handleAddTasks}
                      type="button"
                    >
                      Add selected ({selectedBacklogTaskIds.length})
                    </button>
                  </div>
                  {isBacklogLoading ? (
                    <p className="workspace-panel-copy">Loading backlog…</p>
                  ) : backlog.length === 0 ? (
                    <p className="workspace-panel-copy">
                      The Product Backlog is empty. Create tasks in the backlog before planning this sprint.
                    </p>
                  ) : (
                    <div className="task-table-wrap">
                      <table className="task-table sprint-task-table">
                        <thead>
                          <tr>
                            <th scope="col">Select</th>
                            <th scope="col">Task</th>
                            <th scope="col">Type</th>
                            <th scope="col">Priority</th>
                            <th scope="col">Status</th>
                            <th scope="col">Points</th>
                            <th scope="col">Assignee</th>
                          </tr>
                        </thead>
                        <tbody>
                          {backlog.map((task) => (
                            <tr key={task.id}>
                              <td>
                                <input
                                  aria-label={`Select ${task.taskKey}`}
                                  checked={selectedBacklogTaskIds.includes(task.id)}
                                  onChange={(event) =>
                                    toggleSelection(
                                      task.id,
                                      event.target.checked,
                                      setSelectedBacklogTaskIds,
                                    )
                                  }
                                  type="checkbox"
                                />
                              </td>
                              <td>
                                <span className="task-key">{task.taskKey}</span>
                                <strong className="sprint-task-title">{task.title}</strong>
                              </td>
                              <td>{formatLabel(task.type)}</td>
                              <td>{task.priority}</td>
                              <td>{formatLabel(task.status)}</td>
                              <td>{task.storyPoints ?? "—"}</td>
                              <td>{task.assignee?.name ?? "Unassigned"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {backlogPagination?.totalPages > 1 && (
                    <div className="member-pagination">
                      <button
                        className="button button-quiet button-small"
                        disabled={backlogPage <= 1 || isBacklogLoading}
                        onClick={() => {
                          setIsBacklogLoading(true);
                          setSelectedBacklogTaskIds([]);
                          setBacklogPage((page) => page - 1);
                        }}
                        type="button"
                      >
                        Previous
                      </button>
                      <span>
                        Page {backlogPage} of {backlogPagination.totalPages}
                      </span>
                      <button
                        className="button button-quiet button-small"
                        disabled={
                          backlogPage >= backlogPagination.totalPages ||
                          isBacklogLoading
                        }
                        onClick={() => {
                          setIsBacklogLoading(true);
                          setSelectedBacklogTaskIds([]);
                          setBacklogPage((page) => page + 1);
                        }}
                        type="button"
                      >
                        Next
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default SprintManagement;
