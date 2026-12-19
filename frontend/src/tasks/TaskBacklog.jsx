import { useCallback, useEffect, useState } from "react";
import { getProjectMembers } from "../projects/projectApi.js";
import {
  createTask,
  getProjectTasks,
  getTask,
  reorderProjectBacklog,
  updateTask,
  updateTaskStatus,
} from "./taskApi.js";

const TASK_TYPES = [
  "USER_STORY",
  "TASK",
  "BUG",
  "TECHNICAL_DEBT",
  "IMPROVEMENT",
];
const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
const STATUSES = ["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"];
const STORY_POINTS = [1, 2, 3, 5, 8, 13];
const PAGE_LIMIT = 25;

const emptyTaskForm = () => ({
  title: "",
  description: "",
  type: "TASK",
  priority: "MEDIUM",
  status: "TODO",
  storyPoints: "",
  assigneeId: "",
  dueDate: "",
  acceptanceCriteria: "",
});

const toTaskForm = (task) => ({
  title: task.title,
  description: task.description ?? "",
  type: task.type,
  priority: task.priority,
  status: task.status,
  storyPoints: task.storyPoints === null ? "" : String(task.storyPoints),
  assigneeId: task.assigneeId ?? "",
  dueDate: task.dueDate ? task.dueDate.slice(0, 10) : "",
  acceptanceCriteria: task.acceptanceCriteria ?? "",
});

const toTaskPayload = (form, canAssignTasks) => ({
  title: form.title,
  description: form.description,
  type: form.type,
  priority: form.priority,
  status: form.status,
  storyPoints: form.storyPoints === "" ? null : Number(form.storyPoints),
  ...(canAssignTasks ? { assigneeId: form.assigneeId || null } : {}),
  dueDate: form.dueDate || null,
  acceptanceCriteria: form.acceptanceCriteria,
});

const formatLabel = (value) => value.replaceAll("_", " ");
const formatDueDate = (value) =>
  value
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
        new Date(value),
      )
    : "—";

function TaskForm({
  form,
  onChange,
  members,
  canAssignTasks,
  isSaving,
  onCancel,
  submitLabel,
}) {
  return (
    <div className="task-form">
      <label>
        Title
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
          maxLength={10000}
          onChange={(event) => onChange("description", event.target.value)}
          rows={3}
          value={form.description}
        />
      </label>
      <div className="task-form-grid">
        <label>
          Type
          <select
            onChange={(event) => onChange("type", event.target.value)}
            value={form.type}
          >
            {TASK_TYPES.map((type) => (
              <option key={type} value={type}>{formatLabel(type)}</option>
            ))}
          </select>
        </label>
        <label>
          Priority
          <select
            onChange={(event) => onChange("priority", event.target.value)}
            value={form.priority}
          >
            {PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>{priority}</option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select
            onChange={(event) => onChange("status", event.target.value)}
            value={form.status}
          >
            {STATUSES.map((status) => (
              <option key={status} value={status}>{formatLabel(status)}</option>
            ))}
          </select>
        </label>
        <label>
          Story points
          <select
            onChange={(event) => onChange("storyPoints", event.target.value)}
            value={form.storyPoints}
          >
            <option value="">Not estimated</option>
            {STORY_POINTS.map((points) => (
              <option key={points} value={points}>{points}</option>
            ))}
          </select>
        </label>
        {canAssignTasks && (
          <label>
            Assignee
            <select
              onChange={(event) => onChange("assigneeId", event.target.value)}
              value={form.assigneeId}
            >
              <option value="">Unassigned</option>
              {form.assigneeId &&
                !members.some((member) => member.user?.id === form.assigneeId) && (
                  <option value={form.assigneeId}>Current assignee (not active)</option>
                )}
              {members.map((member) => (
                <option key={member.user.id} value={member.user.id}>
                  {member.user.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Due date
          <input
            onChange={(event) => onChange("dueDate", event.target.value)}
            type="date"
            value={form.dueDate}
          />
        </label>
      </div>
      <label>
        Acceptance criteria
        <textarea
          maxLength={5000}
          onChange={(event) =>
            onChange("acceptanceCriteria", event.target.value)
          }
          rows={3}
          value={form.acceptanceCriteria}
        />
      </label>
      <div className="task-form-actions">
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
          disabled={isSaving || !form.title.trim()}
          type="submit"
        >
          {isSaving ? "Saving…" : submitLabel}
        </button>
      </div>
    </div>
  );
}

function TaskBacklog({ projectId, accessToken, permissions, readOnly }) {
  const [tasks, setTasks] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [members, setMembers] = useState([]);
  const [filtersDraft, setFiltersDraft] = useState({
    status: "",
    priority: "",
    type: "",
    assigneeId: "",
    q: "",
  });
  const [filters, setFilters] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [selectedTask, setSelectedTask] = useState(null);
  const [taskForm, setTaskForm] = useState(emptyTaskForm);
  const [detailLoading, setDetailLoading] = useState(false);

  const refreshTasks = useCallback(async () => {
    const result = await getProjectTasks(accessToken, projectId, {
      page,
      limit: PAGE_LIMIT,
      ...filters,
    });
    setTasks(result.tasks);
    setPagination(result.pagination);
  }, [accessToken, filters, page, projectId]);

  useEffect(() => {
    let active = true;
    getProjectTasks(accessToken, projectId, {
      page,
      limit: PAGE_LIMIT,
      ...filters,
    })
      .then((result) => {
        if (active) {
          setTasks(result.tasks);
          setPagination(result.pagination);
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
  }, [accessToken, filters, page, projectId]);

  useEffect(() => {
    let active = true;
    const loadMembers = async () => {
      const firstPage = await getProjectMembers(
        accessToken,
        projectId,
        1,
        100,
      );
      const remaining = await Promise.all(
        Array.from(
          { length: Math.max(0, firstPage.pagination.totalPages - 1) },
          (_, index) =>
            getProjectMembers(accessToken, projectId, index + 2, 100),
        ),
      );
      if (active) {
        setMembers(
          [...firstPage.members, ...remaining.flatMap((result) => result.members)]
            .filter(
              (member) =>
                member.membershipStatus === "ACTIVE" && member.user?.id,
            )
            .sort((left, right) =>
              left.user.name.localeCompare(right.user.name),
            ),
        );
      }
    };
    loadMembers().catch((requestError) => {
      if (active) {
        setError(requestError.message);
      }
    });
    return () => {
      active = false;
    };
  }, [accessToken, permissions.canAssignTasks, projectId]);

  const changeForm = (field, value) =>
    setTaskForm((current) => ({ ...current, [field]: value }));

  const resetMessages = () => {
    setError("");
    setNotice("");
  };

  const handleCreate = async (event) => {
    event.preventDefault();
    resetMessages();
    setIsSaving(true);
    try {
      await createTask(
        accessToken,
        projectId,
        toTaskPayload(taskForm, permissions.canAssignTasks),
      );
      setIsCreating(false);
      setTaskForm(emptyTaskForm());
      await refreshTasks();
      setNotice("Task created.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenTask = async (task) => {
    resetMessages();
    setDetailLoading(true);
    try {
      const result = await getTask(accessToken, task.id);
      setSelectedTask(result.task);
      setTaskForm(toTaskForm(result.task));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveTask = async (event) => {
    event.preventDefault();
    if (!selectedTask) {
      return;
    }
    resetMessages();
    setIsSaving(true);
    try {
      const result = await updateTask(
        accessToken,
        selectedTask.id,
        toTaskPayload(taskForm, permissions.canAssignTasks),
      );
      setSelectedTask(result.task);
      setTaskForm(toTaskForm(result.task));
      await refreshTasks();
      setNotice("Task details saved.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveStatus = async () => {
    if (!selectedTask) {
      return;
    }
    resetMessages();
    setIsSaving(true);
    try {
      const result = await updateTaskStatus(
        accessToken,
        selectedTask.id,
        taskForm.status,
      );
      setSelectedTask(result.task);
      setTaskForm(toTaskForm(result.task));
      await refreshTasks();
      setNotice("Task status updated.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleFilterSubmit = (event) => {
    event.preventDefault();
    setIsLoading(true);
    setPage(1);
    setFilters({ ...filtersDraft });
  };

  const changePage = (nextPage) => {
    setIsLoading(true);
    setPage(nextPage);
  };

  const handleReorder = async (task, index, direction) => {
    if (readOnly || !permissions.canManageBacklog) {
      return;
    }
    resetMessages();
    setIsSaving(true);
    try {
      let neighbor;
      if (direction === "up" && index > 0) {
        neighbor = { task: tasks[index - 1], beforeTaskId: tasks[index - 1].id };
      } else if (direction === "down" && index < tasks.length - 1) {
        neighbor = { task: tasks[index + 1], beforeTaskId: task.id };
      } else if (direction === "up" && page > 1) {
        const previousPage = await getProjectTasks(accessToken, projectId, {
          page: page - 1,
          limit: PAGE_LIMIT,
          ...filters,
        });
        const previousTask =
          previousPage.tasks[previousPage.tasks.length - 1];
        neighbor = { task: previousTask, beforeTaskId: previousTask?.id };
      } else if (
        direction === "down" &&
        pagination &&
        page < pagination.totalPages
      ) {
        const nextPage = await getProjectTasks(accessToken, projectId, {
          page: page + 1,
          limit: PAGE_LIMIT,
          ...filters,
        });
        neighbor = { task: nextPage.tasks[0], beforeTaskId: task.id };
      }
      if (!neighbor?.task) {
        return;
      }
      const taskIds =
        direction === "up" ? [task.id] : [neighbor.task.id];
      await reorderProjectBacklog(
        accessToken,
        projectId,
        taskIds,
        direction === "up" ? neighbor.beforeTaskId : task.id,
      );
      await refreshTasks();
      setNotice("Backlog order updated.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const hasActiveFilters = Object.values(filters).some(Boolean);

  return (
    <>
      <section className="workspace-panel task-backlog-panel" aria-labelledby="task-backlog-heading">
        <div className="workspace-panel-heading">
          <div>
            <p className="eyebrow">PRODUCT BACKLOG</p>
            <h2 id="task-backlog-heading">Tasks</h2>
          </div>
          {permissions.canManageBacklog && !readOnly && (
            <button
              className="button button-primary"
              onClick={() => {
                resetMessages();
                setTaskForm(emptyTaskForm());
                setIsCreating((current) => !current);
              }}
              type="button"
            >
              {isCreating ? "Close form" : "Create task"}
            </button>
          )}
        </div>
        {notice && <p className="form-success" role="status">{notice}</p>}
        {error && <p className="form-error workspace-alert" role="alert">{error}</p>}
        {isCreating && permissions.canManageBacklog && !readOnly && (
          <div className="task-create-panel">
            <h3>New backlog task</h3>
              <form onSubmit={handleCreate}>
              <TaskForm
                canAssignTasks={permissions.canAssignTasks}
                form={taskForm}
                isSaving={isSaving}
                members={members}
                onCancel={() => setIsCreating(false)}
                onChange={changeForm}
                submitLabel="Create task"
              />
            </form>
          </div>
        )}
        <form className="task-filter-form" onSubmit={handleFilterSubmit}>
          <label>
            Search
            <input
              maxLength={100}
              onChange={(event) =>
                setFiltersDraft({ ...filtersDraft, q: event.target.value })
              }
              placeholder="Task title or key"
              value={filtersDraft.q}
            />
          </label>
          <label>
            Status
            <select
              onChange={(event) =>
                setFiltersDraft({ ...filtersDraft, status: event.target.value })
              }
              value={filtersDraft.status}
            >
              <option value="">Any status</option>
              {STATUSES.map((status) => (
                <option key={status} value={status}>{formatLabel(status)}</option>
              ))}
            </select>
          </label>
          <label>
            Priority
            <select
              onChange={(event) =>
                setFiltersDraft({ ...filtersDraft, priority: event.target.value })
              }
              value={filtersDraft.priority}
            >
              <option value="">Any priority</option>
              {PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>{priority}</option>
              ))}
            </select>
          </label>
          <label>
            Type
            <select
              onChange={(event) =>
                setFiltersDraft({ ...filtersDraft, type: event.target.value })
              }
              value={filtersDraft.type}
            >
              <option value="">Any type</option>
              {TASK_TYPES.map((type) => (
                <option key={type} value={type}>{formatLabel(type)}</option>
              ))}
            </select>
          </label>
          <label>
            Assignee
            <select
              onChange={(event) =>
                setFiltersDraft({
                  ...filtersDraft,
                  assigneeId: event.target.value,
                })
              }
              value={filtersDraft.assigneeId}
            >
              <option value="">Anyone</option>
              <option value="unassigned">Unassigned</option>
              {members.map((member) => (
                <option key={member.user.id} value={member.user.id}>
                  {member.user.name}
                </option>
              ))}
            </select>
          </label>
          <button className="button button-quiet" type="submit">Apply filters</button>
        </form>
        {isLoading ? (
          <p className="workspace-panel-copy">Loading backlog…</p>
        ) : tasks.length === 0 ? (
          <div className="task-empty-state">
            <h3>{hasActiveFilters ? "No matching tasks" : "The backlog is empty"}</h3>
            <p className="workspace-panel-copy">
              {hasActiveFilters
                ? "Try changing or clearing the filters."
              : permissions.canManageBacklog
                ? "Create the first task to start organizing project work."
                : "No backlog tasks have been added to this project yet."}
            </p>
          </div>
        ) : (
          <div className="task-table-wrap">
            <table className="task-table">
              <thead>
                <tr>
                  <th scope="col">Task</th>
                  <th scope="col">Type</th>
                  <th scope="col">Priority</th>
                  <th scope="col">Status</th>
                  <th scope="col">Points</th>
                  <th scope="col">Assignee</th>
                  {permissions.canManageBacklog && !readOnly && !hasActiveFilters && (
                    <th scope="col">Order</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {tasks.map((task, index) => (
                  <tr key={task.id}>
                    <td>
                      <span className="task-key">{task.taskKey}</span>
                      <button
                        className="task-title-link"
                        onClick={() => handleOpenTask(task)}
                        type="button"
                      >
                        {task.title}
                      </button>
                    </td>
                    <td>{formatLabel(task.type)}</td>
                    <td>{task.priority}</td>
                    <td>{formatLabel(task.status)}</td>
                    <td>{task.storyPoints ?? "—"}</td>
                    <td>{task.assignee?.name ?? "Unassigned"}</td>
                    {permissions.canManageBacklog &&
                      !readOnly &&
                      !hasActiveFilters && (
                        <td>
                          <div className="task-order-actions">
                            <button
                              aria-label={`Move ${task.taskKey} up`}
                              className="button button-quiet button-small"
                              disabled={isSaving || (index === 0 && page === 1)}
                              onClick={() => handleReorder(task, index, "up")}
                              type="button"
                            >
                              ↑
                            </button>
                            <button
                              aria-label={`Move ${task.taskKey} down`}
                              className="button button-quiet button-small"
                              disabled={
                                isSaving ||
                                (index === tasks.length - 1 &&
                                  (!pagination || page >= pagination.totalPages))
                              }
                              onClick={() => handleReorder(task, index, "down")}
                              type="button"
                            >
                              ↓
                            </button>
                          </div>
                        </td>
                      )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pagination && pagination.totalPages > 1 && (
          <div className="member-pagination">
            <button
              className="button button-quiet button-small"
              disabled={page <= 1 || isLoading}
              onClick={() => changePage(page - 1)}
              type="button"
            >
              Previous
            </button>
            <span>Page {page} of {pagination.totalPages}</span>
            <button
              className="button button-quiet button-small"
              disabled={page >= pagination.totalPages || isLoading}
              onClick={() => changePage(page + 1)}
              type="button"
            >
              Next
            </button>
          </div>
        )}
      </section>

      {detailLoading && (
        <div className="task-modal-backdrop">
          <div className="workspace-panel task-modal" role="status">Loading task…</div>
        </div>
      )}
      {selectedTask && (
        <div className="task-modal-backdrop">
          <section
            aria-labelledby="task-detail-heading"
            aria-modal="true"
            className="workspace-panel task-modal"
            role="dialog"
          >
            <div className="workspace-panel-heading">
              <div>
                <p className="eyebrow">{selectedTask.taskKey}</p>
                <h2 id="task-detail-heading">Task details</h2>
                <p className="task-audit-meta">
                  Reported by {selectedTask.reporter?.name ?? "Unavailable"} ·{" "}
                  Created {formatDueDate(selectedTask.createdAt)} · Updated{" "}
                  {formatDueDate(selectedTask.updatedAt)} · Backlog order{" "}
                  {selectedTask.backlogOrder}
                </p>
              </div>
              <button
                aria-label="Close task details"
                className="button button-quiet"
                onClick={() => setSelectedTask(null)}
                type="button"
              >
                Close
              </button>
            </div>
            {notice && <p className="form-success" role="status">{notice}</p>}
            {error && <p className="form-error workspace-alert" role="alert">{error}</p>}
            {permissions.canManageBacklog && !readOnly ? (
              <form onSubmit={handleSaveTask}>
                <TaskForm
                  canAssignTasks={permissions.canAssignTasks}
                  form={taskForm}
                  isSaving={isSaving}
                  members={members}
                  onChange={changeForm}
                  submitLabel="Save task"
                />
              </form>
            ) : (
              <>
                <h3>{selectedTask.title}</h3>
                <p>{selectedTask.description || "No description provided."}</p>
                <dl className="task-detail-grid">
                  <div><dt>Type</dt><dd>{formatLabel(selectedTask.type)}</dd></div>
                  <div><dt>Priority</dt><dd>{selectedTask.priority}</dd></div>
                  <div><dt>Story points</dt><dd>{selectedTask.storyPoints ?? "—"}</dd></div>
                  <div><dt>Assignee</dt><dd>{selectedTask.assignee?.name ?? "Unassigned"}</dd></div>
                  <div><dt>Reporter</dt><dd>{selectedTask.reporter?.name ?? "Unavailable"}</dd></div>
                  <div><dt>Due date</dt><dd>{formatDueDate(selectedTask.dueDate)}</dd></div>
                  <div><dt>Sprint</dt><dd>{selectedTask.sprintId ?? "Product backlog"}</dd></div>
                  <div><dt>Project</dt><dd>{selectedTask.projectId}</dd></div>
                  <div><dt>Task ID</dt><dd>{selectedTask.id}</dd></div>
                  <div><dt>Acceptance criteria</dt><dd>{selectedTask.acceptanceCriteria || "—"}</dd></div>
                </dl>
                {permissions.canUpdateTaskStatus && !readOnly && (
                  <div className="task-status-editor">
                    <label>
                      Status
                      <select
                        onChange={(event) =>
                          changeForm("status", event.target.value)
                        }
                        value={taskForm.status}
                      >
                        {STATUSES.map((status) => (
                          <option key={status} value={status}>{formatLabel(status)}</option>
                        ))}
                      </select>
                    </label>
                    <button
                      className="button button-primary"
                      disabled={isSaving || taskForm.status === selectedTask.status}
                      onClick={handleSaveStatus}
                      type="button"
                    >
                      {isSaving ? "Saving…" : "Update status"}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}

export default TaskBacklog;
