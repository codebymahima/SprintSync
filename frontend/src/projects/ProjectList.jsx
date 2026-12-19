import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { createWorkspaceProject, getWorkspaceProjects } from "./projectApi.js";

async function getWorkspaceProjectSummary(accessToken, workspaceId) {
  const firstPage = await getWorkspaceProjects(accessToken, workspaceId, 1, 100);
  const remainingPages = await Promise.all(
    Array.from({ length: Math.max(0, firstPage.pagination.totalPages - 1) }, (_, index) =>
      getWorkspaceProjects(accessToken, workspaceId, index + 2, 100),
    ),
  );
  const projects = [
    ...firstPage.projects,
    ...remainingPages.flatMap((page) => page.projects),
  ];
  return {
    total: firstPage.pagination.total,
    active: projects.filter((project) => project.status === "ACTIVE").length,
  };
}

function ProjectList({ accessToken, workspace, canCreate, onProjectsLoaded }) {
  const [projects, setProjects] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    getWorkspaceProjects(accessToken, workspace.id, page)
      .then((data) => {
        if (active) {
          setProjects(data.projects);
          setPagination(data.pagination);
          setError("");
          if (onProjectsLoaded) {
            getWorkspaceProjectSummary(accessToken, workspace.id)
              .then((summary) => {
                if (active) {
                  onProjectsLoaded(summary);
                }
              })
              .catch((requestError) => {
                if (active) {
                  setError(requestError.message);
                }
              });
          }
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
  }, [accessToken, onProjectsLoaded, page, workspace.id]);

  const handleCreate = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    setError("");
    setNotice("");
    setIsSaving(true);
    const formData = new FormData(event.currentTarget);
    try {
      const data = await createWorkspaceProject(accessToken, workspace.id, {
        name: formData.get("name"),
        key: formData.get("key"),
        description: formData.get("description"),
      });
      setProjects((current) => [
        { ...data.project, roles: data.membership.roles },
        ...current,
      ]);
      setShowForm(false);
      setNotice(`Project ${data.project.key} created. You are its Project Manager.`);
      form.reset();
      if (onProjectsLoaded) {
        getWorkspaceProjectSummary(accessToken, workspace.id)
          .then(onProjectsLoaded)
          .catch((requestError) => {
            setError(`Project created, but the dashboard summary could not refresh: ${requestError.message}`);
          });
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="workspace-panel project-list-panel" aria-labelledby="projects-heading">
      <div className="workspace-panel-heading">
        <div>
          <p className="eyebrow">PROJECTS</p>
          <h2 id="projects-heading">Your projects</h2>
        </div>
        {canCreate && (
          <button
            className="button button-primary"
            onClick={() => setShowForm((visible) => !visible)}
            type="button"
          >
            {showForm ? "Close form" : "Create project"}
          </button>
        )}
      </div>
      {notice && <p className="form-success" role="status">{notice}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {showForm && canCreate && (
        <form className="workspace-form project-create-form" onSubmit={handleCreate}>
          <label>
            Project name
            <input autoComplete="off" maxLength={100} name="name" required />
          </label>
          <label>
            Project key
            <input
              autoComplete="off"
              maxLength={10}
              minLength={2}
              name="key"
              pattern="[A-Za-z][A-Za-z0-9]{1,9}"
              required
            />
          </label>
          <label>
            Description <span className="optional-label">Optional</span>
            <textarea maxLength={2000} name="description" rows={3} />
          </label>
          <p className="workspace-panel-copy">
            Project keys are unique within this workspace. You will be added
            with the Project Manager role.
          </p>
          <button className="button button-primary" disabled={isSaving} type="submit">
            {isSaving ? "Creating…" : "Create project"}
          </button>
        </form>
      )}
      {isLoading ? (
        <p className="workspace-loading">Loading projects…</p>
      ) : projects.length === 0 ? (
        <div className="project-empty-state">
          <h3>No projects available</h3>
          <p className="workspace-panel-copy">
            Workspace membership does not automatically grant project access.
            Create a project or ask a Project Manager to add you.
          </p>
        </div>
      ) : (
        <div className="project-card-grid">
          {projects.map((project) => (
            <Link
              className="project-card"
              key={project.id}
              to={`/app/projects/${project.id}`}
            >
              <div className="workspace-card-heading">
                <span className="project-key">{project.key}</span>
                <span className={`workspace-status status-${project.status.toLowerCase()}`}>
                  {project.status}
                </span>
              </div>
              <h3>{project.name}</h3>
              <p>{project.description || "No project description provided."}</p>
              <div className="project-card-roles">
                {project.roles.map((role) => (
                  <span key={role}>{role.replaceAll("_", " ")}</span>
                ))}
              </div>
            </Link>
          ))}
        </div>
      )}
      {pagination && pagination.totalPages > 1 && (
        <div className="member-pagination">
          <button
            className="button button-quiet button-small"
            disabled={page <= 1}
            onClick={() => setPage((current) => current - 1)}
            type="button"
          >
            Previous
          </button>
          <span>Page {pagination.page} of {pagination.totalPages}</span>
          <button
            className="button button-quiet button-small"
            disabled={page >= pagination.totalPages}
            onClick={() => setPage((current) => current + 1)}
            type="button"
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}

export default ProjectList;
