import { useEffect, useState } from "react";
import ActivityFeed from "../activity/ActivityFeed.jsx";
import { getProjectMeetings } from "../meetings/meetingApi.js";
import { getProjectSprints } from "../sprints/sprintApi.js";
import { getProjectTasks } from "../tasks/taskApi.js";

const TASK_STATUSES = ["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"];

const label = (value) => value.replaceAll("_", " ");

async function loadScheduledMeetings(accessToken, projectId) {
  const firstPage = await getProjectMeetings(accessToken, projectId, {
    page: 1,
    limit: 100,
    status: "SCHEDULED",
  });
  if (firstPage.pagination.totalPages <= 1) {
    return firstPage.meetings;
  }
  const remainingPages = await Promise.all(
    Array.from({ length: firstPage.pagination.totalPages - 1 }, (_, index) =>
      getProjectMeetings(accessToken, projectId, {
        page: index + 2,
        limit: 100,
        status: "SCHEDULED",
      }),
    ),
  );
  return [
    ...firstPage.meetings,
    ...remainingPages.flatMap((page) => page.meetings),
  ];
}

function ProjectOverview({
  accessToken,
  project,
  projectId,
  memberCount,
  onNavigate,
}) {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      ...TASK_STATUSES.map((status) =>
        getProjectTasks(accessToken, projectId, { page: 1, limit: 1, status }),
      ),
      getProjectSprints(accessToken, projectId, { page: 1, limit: 100, status: "ACTIVE" }),
      loadScheduledMeetings(accessToken, projectId),
    ])
      .then((results) => {
        if (active) {
          setSummary({
            taskCounts: results.slice(0, TASK_STATUSES.length).map((result, index) => ({
              status: TASK_STATUSES[index],
              count: result.pagination.total,
            })),
            activeSprints: results[TASK_STATUSES.length].sprints,
            meetings: results[TASK_STATUSES.length + 1],
          });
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
  }, [accessToken, projectId]);

  const upcomingMeetings = (summary?.meetings ?? [])
    .filter((meeting) => new Date(meeting.scheduledAt) >= new Date())
    .sort((left, right) => new Date(left.scheduledAt) - new Date(right.scheduledAt))
    .slice(0, 3);
  const nextMeeting = upcomingMeetings[0];

  return (
    <div className="project-overview">
      <section className="project-overview-grid">
        <article className="workspace-panel project-overview-card project-team-summary">
          <span aria-hidden="true" className="overview-card-icon">TM</span>
          <div>
            <p className="overview-card-label">Project team</p>
            <strong>{memberCount ?? "—"}</strong>
            <span>project members</span>
          </div>
          <button className="text-button" onClick={() => onNavigate("members")} type="button">
            Manage members <span aria-hidden="true">→</span>
          </button>
        </article>
        <article className="workspace-panel project-overview-card">
          <span aria-hidden="true" className="overview-card-icon accent">SP</span>
          <div>
            <p className="overview-card-label">Active sprint</p>
            <strong className="overview-card-title">
              {summary?.activeSprints?.[0]?.name ?? (summary ? "No active sprint" : "Loading…")}
            </strong>
            <span>
              {summary?.activeSprints?.[0]
                ? `Sprint in progress`
                : "Plan and start a sprint when ready"}
            </span>
          </div>
          <button className="text-button" onClick={() => onNavigate("sprints")} type="button">
            View sprints <span aria-hidden="true">→</span>
          </button>
        </article>
        <article className="workspace-panel project-overview-card project-meetings-summary">
          <span aria-hidden="true" className="overview-card-icon">MT</span>
          <div>
            <p className="overview-card-label">Next meeting</p>
            <strong className="overview-card-title">
              {nextMeeting?.title ?? (summary ? "Nothing scheduled" : "Loading…")}
            </strong>
            <span>
              {nextMeeting
                ? new Intl.DateTimeFormat(undefined, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }).format(new Date(nextMeeting.scheduledAt))
                : "No upcoming meetings"}
            </span>
          </div>
          <button className="text-button" onClick={() => onNavigate("meetings")} type="button">
            Open meetings <span aria-hidden="true">→</span>
          </button>
        </article>
      </section>

      <section aria-labelledby="task-status-summary-heading" className="workspace-panel task-status-summary">
        <div className="workspace-panel-heading">
          <div>
            <p className="eyebrow">DELIVERY OVERVIEW</p>
            <h2 id="task-status-summary-heading">Task status</h2>
          </div>
          <button className="button button-quiet button-small" onClick={() => onNavigate("board")} type="button">
            Open Scrum board
          </button>
        </div>
        {error ? (
          <p className="form-error" role="alert">{error}</p>
        ) : summary ? (
          <div className="task-status-summary-grid">
            {TASK_STATUSES.map((status, index) => (
              <div className={`task-status-summary-item task-status-${status.toLowerCase()}`} key={status}>
                <span>{label(status)}</span>
                <strong>{summary.taskCounts[index].count}</strong>
              </div>
            ))}
          </div>
        ) : (
          <p className="workspace-panel-copy">Loading project data…</p>
        )}
      </section>

      <section className="project-overview-lower">
        <section aria-labelledby="upcoming-meetings-heading" className="workspace-panel upcoming-meetings-panel">
          <div className="workspace-panel-heading">
            <div>
              <p className="eyebrow">TEAM RITUALS</p>
              <h2 id="upcoming-meetings-heading">Upcoming meetings</h2>
            </div>
            <button className="text-button" onClick={() => onNavigate("meetings")} type="button">
              View all
            </button>
          </div>
          {summary && upcomingMeetings.length > 0 ? (
            <ul className="upcoming-meetings-list">
              {upcomingMeetings.map((meeting) => (
                <li key={meeting.id}>
                  <span className="meeting-date-icon" aria-hidden="true">M</span>
                  <span>
                    <strong>{meeting.title}</strong>
                    <small>
                      {new Intl.DateTimeFormat(undefined, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(meeting.scheduledAt))}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="workspace-panel-copy">
              {summary ? "No upcoming meetings are scheduled." : "Loading meetings…"}
            </p>
          )}
        </section>
        <ActivityFeed accessToken={accessToken} projectId={projectId} />
      </section>
      <p className="sr-only">Project status: {project.status}</p>
    </div>
  );
}

export default ProjectOverview;
