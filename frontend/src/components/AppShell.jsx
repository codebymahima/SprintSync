import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import NotificationCenter from "../notifications/NotificationCenter.jsx";

function AppShell({
  accessToken,
  user,
  workspaces = [],
  workspaceId = "",
  navItems,
  onLogout,
  children,
}) {
  const navigate = useNavigate();
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  return (
    <div className="app-layout">
      <aside className="app-sidebar">
        <Link aria-label="SprintSync overview" className="brand app-brand" to="/app">
          <span className="brand-mark">S</span>
          <span>SprintSync</span>
        </Link>
        <p className="app-sidebar-label">WORKSPACE</p>
        <nav aria-label="Workspace navigation" className="app-sidebar-nav">
          {navItems.map((item) =>
            item.onClick ? (
              <button
                aria-current={item.active ? "page" : undefined}
                aria-label={
                  item.badge > 0
                    ? `${item.label}, ${item.badge} ${item.badgeLabel || "items"}`
                    : undefined
                }
                className={`app-nav-link${item.active ? " is-active" : ""}`}
                key={item.label}
                onClick={item.onClick}
                type="button"
              >
                <span aria-hidden="true" className={`nav-icon nav-icon-${item.icon}`} />
                <span className="app-nav-label">{item.label}</span>
                {item.badge > 0 && (
                  <span
                    aria-label={`${item.badge} ${item.badgeLabel || "items"}`}
                    className="app-nav-badge"
                  >
                    {item.badge > 99 ? "99+" : item.badge}
                  </span>
                )}
              </button>
            ) : (
              <Link
                aria-current={item.active ? "page" : undefined}
                aria-label={
                  item.badge > 0
                    ? `${item.label}, ${item.badge} ${item.badgeLabel || "items"}`
                    : undefined
                }
                className={`app-nav-link${item.active ? " is-active" : ""}`}
                key={item.label}
                to={item.to}
              >
                <span aria-hidden="true" className={`nav-icon nav-icon-${item.icon}`} />
                <span className="app-nav-label">{item.label}</span>
                {item.badge > 0 && (
                  <span
                    aria-label={`${item.badge} ${item.badgeLabel || "items"}`}
                    className="app-nav-badge"
                  >
                    {item.badge > 99 ? "99+" : item.badge}
                  </span>
                )}
              </Link>
            ),
          )}
        </nav>
        <div className="app-sidebar-footer">
          <span className="app-sidebar-avatar" aria-hidden="true">
            {user.name.charAt(0).toUpperCase()}
          </span>
          <span className="app-sidebar-user">
            <strong>{user.name}</strong>
            <span>{user.email}</span>
          </span>
        </div>
      </aside>
      <div className="app-main">
        <header className="app-topbar">
          <label className="app-workspace-picker">
            <span className="sr-only">Switch workspace</span>
            <select
              aria-label="Switch workspace"
              onChange={(event) =>
                navigate(
                  event.target.value
                    ? `/app/workspaces/${event.target.value}`
                    : "/app",
                )
              }
              value={workspaceId || ""}
            >
              <option value="">All workspaces</option>
              {workspaces.map((workspace) => (
                <option key={workspace.id} value={workspace.id}>
                  {workspace.name}
                </option>
              ))}
            </select>
          </label>
          <div className="app-topbar-actions">
            <NotificationCenter accessToken={accessToken} />
            <span aria-hidden="true" className="app-topbar-divider" />
            <div className="app-profile">
              <button
                aria-expanded={isProfileOpen}
                aria-haspopup="menu"
                className="app-profile-trigger"
                onClick={() => setIsProfileOpen((open) => !open)}
                type="button"
              >
                <span aria-hidden="true" className="app-sidebar-avatar app-topbar-avatar">
                  {user.name.charAt(0).toUpperCase()}
                </span>
                <span className="app-topbar-user">{user.name}</span>
                <span aria-hidden="true" className="app-profile-chevron">⌄</span>
              </button>
              {isProfileOpen && (
                <div className="app-profile-menu" role="menu">
                  <strong>{user.name}</strong>
                  <span>{user.email}</span>
                  <button
                    className="button button-quiet"
                    onClick={onLogout}
                    role="menuitem"
                    type="button"
                  >
                    Log out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <div className="app-content">{children}</div>
      </div>
    </div>
  );
}

export default AppShell;
