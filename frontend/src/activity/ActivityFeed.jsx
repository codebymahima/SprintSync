import { useCallback, useEffect, useState } from "react";
import { getProjectActivities } from "./activityApi.js";

const PAGE_LIMIT = 20;

const formatDate = (value) =>
  new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));

function ActivityFeed({ accessToken, projectId }) {
  const [activities, setActivities] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [loadedProjectId, setLoadedProjectId] = useState(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const isLoading = loadedProjectId !== projectId;

  const loadFirstPage = useCallback(async () => {
    const data = await getProjectActivities(accessToken, projectId, {
      page: 1,
      limit: PAGE_LIMIT,
    });
    setActivities(data.activities);
    setPagination(data.pagination);
    setPage(1);
  }, [accessToken, projectId]);

  useEffect(() => {
    let active = true;
    getProjectActivities(accessToken, projectId, {
      page: 1,
      limit: PAGE_LIMIT,
    })
      .then((data) => {
        if (active) {
          setActivities(data.activities);
          setPagination(data.pagination);
          setPage(1);
          setError("");
          setLoadedProjectId(projectId);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.message);
          setLoadedProjectId(projectId);
        }
      })
    return () => {
      active = false;
    };
  }, [accessToken, projectId]);

  const handleLoadMore = async () => {
    const nextPage = page + 1;
    setIsLoadingMore(true);
    setError("");
    try {
      const data = await getProjectActivities(accessToken, projectId, {
        page: nextPage,
        limit: PAGE_LIMIT,
      });
      setActivities((current) => [...current, ...data.activities]);
      setPagination(data.pagination);
      setPage(nextPage);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsLoadingMore(false);
    }
  };

  return (
    <section
      aria-labelledby="project-activity-heading"
      className="workspace-panel activity-feed"
    >
      <div className="workspace-panel-heading">
        <div>
          <p className="eyebrow">PROJECT HISTORY</p>
          <h2 id="project-activity-heading">Activity</h2>
        </div>
        {!isLoading && activities.length > 0 && (
          <span className="member-count">
            {pagination?.total ?? activities.length} events
          </span>
        )}
      </div>
      {error && (
        <div className="activity-error">
          <p className="form-error" role="alert">{error}</p>
          <button
            className="button button-quiet button-small"
            disabled={isLoading}
            onClick={() => {
              setError("");
              setLoadedProjectId(null);
              loadFirstPage()
                .then(() => setLoadedProjectId(projectId))
                .catch((requestError) => {
                  setError(requestError.message);
                  setLoadedProjectId(projectId);
                });
            }}
            type="button"
          >
            Try again
          </button>
        </div>
      )}
      {isLoading ? (
        <p className="workspace-panel-copy">Loading project activity…</p>
      ) : error && activities.length === 0 ? null : activities.length === 0 ? (
        <div className="task-empty-state">
          <h3>No activity yet</h3>
          <p className="workspace-panel-copy">
            Important project changes will appear here.
          </p>
        </div>
      ) : (
        <>
          <ol className="activity-list">
            {activities.map((activity) => (
              <li className="activity-item" key={activity.id}>
                <span className="activity-avatar" aria-hidden="true">
                  {activity.actor?.name?.charAt(0).toUpperCase() ?? "?"}
                </span>
                <div className="activity-item-content">
                  <p>
                    <strong>{activity.actor?.name ?? "Former member"}</strong>{" "}
                    {activity.description}
                  </p>
                  <div className="activity-item-meta">
                    <span>{activity.entityType.replaceAll("_", " ")}</span>
                    <time dateTime={activity.createdAt}>
                      {formatDate(activity.createdAt)}
                    </time>
                  </div>
                </div>
              </li>
            ))}
          </ol>
          {pagination && page < pagination.totalPages && (
            <button
              className="button button-quiet activity-load-more"
              disabled={isLoadingMore}
              onClick={handleLoadMore}
              type="button"
            >
              {isLoadingMore ? "Loading…" : "Load more activity"}
            </button>
          )}
        </>
      )}
    </section>
  );
}

export default ActivityFeed;
