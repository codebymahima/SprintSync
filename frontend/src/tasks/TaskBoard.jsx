import { useEffect, useState } from "react";
import { getProjectTasks, updateTaskStatus } from "./taskApi.js";

const STATUSES = ["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"];

const statusLabel = (status) => status.replaceAll("_", " ");

async function loadAllProjectTasks(accessToken, projectId) {
  const firstPage = await getProjectTasks(accessToken, projectId, {
    page: 1,
    limit: 100,
  });
  if (firstPage.pagination.totalPages <= 1) {
    return firstPage.tasks;
  }
  const remainingPages = await Promise.all(
    Array.from({ length: firstPage.pagination.totalPages - 1 }, (_, index) =>
      getProjectTasks(accessToken, projectId, {
        page: index + 2,
        limit: 100,
      }),
    ),
  );
  return [
    ...firstPage.tasks,
    ...remainingPages.flatMap((page) => page.tasks),
  ];
}

function TaskBoard({ accessToken, projectId, permissions, readOnly }) {
  const [tasks, setTasks] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [savingTaskId, setSavingTaskId] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    loadAllProjectTasks(accessToken, projectId)
      .then((data) => {
        if (active) {
          setTasks(data);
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
  }, [accessToken, projectId]);

  const handleStatusChange = async (task, status) => {
    setSavingTaskId(task.id);
    setError("");
    try {
      await updateTaskStatus(accessToken, task.id, status);
      setTasks((current) =>
        current.map((item) =>
          item.id === task.id ? { ...item, status } : item,
        ),
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingTaskId("");
    }
  };

  return (
    <section aria-labelledby="scrum-board-heading" className="workspace-panel scrum-board">
      <div className="workspace-panel-heading">
        <div>
          <p className="eyebrow">SPRINT WORKFLOW</p>
          <h2 id="scrum-board-heading">Scrum board</h2>
          <p className="workspace-panel-copy">Track project tasks by their current status.</p>
        </div>
      </div>
      {error && <p className="form-error workspace-alert" role="alert">{error}</p>}
      {isLoading ? (
        <p className="workspace-panel-copy">Loading board…</p>
      ) : (
        <div className="scrum-board-columns">
          {STATUSES.map((status) => {
            const columnTasks = tasks.filter((task) => task.status === status);
            return (
              <section
                aria-label={`${statusLabel(status)} tasks`}
                className={`scrum-board-column status-column-${status.toLowerCase()}`}
                key={status}
              >
                <header className="scrum-board-column-heading">
                  <h3>{statusLabel(status)}</h3>
                  <span>{columnTasks.length}</span>
                </header>
                {columnTasks.length === 0 ? (
                  <p className="scrum-board-empty">No tasks here</p>
                ) : (
                  <div className="scrum-board-task-list">
                    {columnTasks.map((task) => (
                      <article className="scrum-board-task" key={task.id}>
                        <div className="scrum-board-task-meta">
                          <span className="task-key">{task.taskKey}</span>
                          <span className={`priority-badge priority-${task.priority.toLowerCase()}`}>
                            {task.priority}
                          </span>
                        </div>
                        <h4>{task.title}</h4>
                        <div className="scrum-board-task-footer">
                          <span>{task.storyPoints ?? "—"} pts</span>
                          <span>{task.assignee?.name ?? "Unassigned"}</span>
                        </div>
                        {permissions.canUpdateTaskStatus && !readOnly ? (
                          <label className="scrum-board-status">
                            <span className="sr-only">Status for {task.taskKey}</span>
                            <select
                              disabled={savingTaskId === task.id}
                              onChange={(event) =>
                                handleStatusChange(task, event.target.value)
                              }
                              value={task.status}
                            >
                              {STATUSES.map((option) => (
                                <option key={option} value={option}>
                                  {statusLabel(option)}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : (
                          <span className="scrum-board-readonly-status">{statusLabel(task.status)}</span>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default TaskBoard;
