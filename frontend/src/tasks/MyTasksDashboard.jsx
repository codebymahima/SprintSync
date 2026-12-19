import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getWorkspaceProjects } from "../projects/projectApi.js";
import { getProjectTasks } from "./taskApi.js";

async function loadAllPages(fetchPage, collectionName) {
  const firstPage = await fetchPage(1);
  const collection = firstPage[collectionName];
  if (firstPage.pagination.totalPages <= 1) {
    return collection;
  }
  const remainingPages = await Promise.all(
    Array.from({ length: firstPage.pagination.totalPages - 1 }, (_, index) =>
      fetchPage(index + 2),
    ),
  );
  return [
    ...collection,
    ...remainingPages.flatMap((page) => page[collectionName]),
  ];
}

const readable = (value) => value.replaceAll("_", " ");

function MyTasksDashboard({ accessToken, userId, workspaces }) {
  const [tasks, setTasks] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const loadTasks = async () => {
      const workspaceProjects = await Promise.all(
        workspaces.map(async (workspace) => {
          const projects = await loadAllPages(
            (page) => getWorkspaceProjects(accessToken, workspace.id, page, 100),
            "projects",
          );
          return projects.map((project) => ({
            ...project,
            workspaceName: workspace.name,
          }));
        }),
      );
      const projects = workspaceProjects.flat();
      const projectTasks = [];
      for (let offset = 0; offset < projects.length; offset += 8) {
        const batch = await Promise.all(
          projects.slice(offset, offset + 8).map(async (project) => {
            const assignedTasks = await loadAllPages(
              (page) =>
                getProjectTasks(accessToken, project.id, {
                  page,
                  limit: 100,
                  assigneeId: userId,
                }),
              "tasks",
            );
            return assignedTasks.map((task) => ({
              ...task,
              projectId: project.id,
              projectKey: project.key,
              projectName: project.name,
              workspaceName: project.workspaceName,
            }));
          }),
        );
        projectTasks.push(...batch);
      }
      return projectTasks.flat().sort(
        (left, right) =>
          new Date(right.updatedAt ?? right.createdAt) -
          new Date(left.updatedAt ?? left.createdAt),
      );
    };

    loadTasks()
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
  }, [accessToken, userId, workspaces]);

  return (
    <section aria-label="My assigned tasks" className="workspace-panel my-tasks-panel">
      <div className="workspace-panel-heading">
        <div>
          <p className="eyebrow">PERSONAL WORK</p>
          <h2>Assigned to me</h2>
        </div>
        {!isLoading && <span className="member-count">{tasks.length} tasks</span>}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {isLoading ? (
        <p className="workspace-panel-copy">Loading your assigned tasks…</p>
      ) : tasks.length === 0 ? (
        <div className="task-empty-state">
          <h3>You’re all caught up</h3>
          <p className="workspace-panel-copy">
            Tasks assigned to you in your accessible projects will appear here.
          </p>
        </div>
      ) : (
        <div className="my-tasks-list">
          {tasks.map((task) => (
            <article className="my-task-card" key={task.id}>
              <div className="my-task-card-main">
                <span className="task-key">{task.taskKey}</span>
                <h3>{task.title}</h3>
                <p>{task.workspaceName} / {task.projectName} · {task.projectKey}</p>
              </div>
              <div className="my-task-card-meta">
                <span className={`workspace-status status-${task.status.toLowerCase()}`}>
                  {readable(task.status)}
                </span>
                <span className={`priority-badge priority-${task.priority.toLowerCase()}`}>
                  {task.priority}
                </span>
                <Link
                  className="button button-quiet button-small"
                  to={`/app/projects/${task.projectId}?tab=backlog`}
                >
                  Open project
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export default MyTasksDashboard;
