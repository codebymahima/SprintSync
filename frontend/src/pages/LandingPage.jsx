import { Link } from "react-router-dom";
import { useAuth } from "../auth/useAuth.js";

const features = [
  {
    title: "Structured workspaces",
    description: "Keep teams, membership, and company access organized.",
  },
  {
    title: "Project management",
    description: "Give each project its own team, permissions, and work.",
  },
  {
    title: "Scrum boards",
    description: "See task progress clearly across the delivery workflow.",
  },
  {
    title: "Sprint planning",
    description: "Plan project scope and follow sprint progress together.",
  },
  {
    title: "Meetings and standups",
    description: "Coordinate team rituals and share updates in context.",
  },
  {
    title: "Thoughtful collaboration",
    description: "Keep notifications, project history, and access boundaries clear.",
  },
];

function LandingPage() {
  const { isLoading, user } = useAuth();

  return (
    <div className="site-shell">
      <header className="topbar">
        <Link className="brand" to="/" aria-label="SprintSync home">
          <span className="brand-mark">S</span>
          SprintSync
        </Link>
        <nav className="topbar-actions" aria-label="Main navigation">
          <a href="#features">Platform</a>
          {user ? (
            <Link className="button button-primary" to="/app">
              Open dashboard
            </Link>
          ) : (
            <>
              <Link className="button button-quiet" to="/login">
                Log in
              </Link>
              <Link className="button button-primary" to="/signup">
                Sign up
              </Link>
            </>
          )}
        </nav>
      </header>

      <main>
        <section className="hero-section">
          <div className="hero-copy">
            <p className="eyebrow">TEAM DELIVERY, IN SYNC</p>
            <h1>Make every sprint move your team forward.</h1>
            <p className="hero-description">
              SprintSync brings workspaces, project planning, and Scrum rituals
              into one clear space for your team.
            </p>
            <div className="hero-actions">
              {user ? (
                <Link className="button button-primary button-large" to="/app">
                  Open dashboard
                </Link>
              ) : (
                <>
                  <Link className="button button-primary button-large" to="/signup">
                    Get started
                  </Link>
                  <Link className="button button-quiet button-large" to="/login">
                    Log in
                  </Link>
                </>
              )}
            </div>
            <p className="hero-note">
              {isLoading
                ? "Your workspace, projects, and Scrum workflow in one place."
                : user
                  ? `Welcome back, ${user.name}. Continue with your team.`
                  : "Create an account first. Set up or join a workspace when you’re ready."}
            </p>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <div className="hero-card">
              <span className="card-label">SPRINTSYNC · PRODUCT PREVIEW</span>
              <div className="card-heading">
                <div>
                  <strong>Team workspace</strong>
                  <span>Projects · Backlog · Sprints</span>
                </div>
                <span className="status-pill">Workspace</span>
              </div>
              <div className="preview-navigation">
                <span>Overview</span>
                <span>Backlog</span>
                <span>Board</span>
              </div>
              <div className="preview-board">
                <div>
                  <span className="preview-column-title">TO DO</span>
                  <span className="preview-task-line" />
                  <span className="preview-task-line short" />
                </div>
                <div>
                  <span className="preview-column-title">IN PROGRESS</span>
                  <span className="preview-task-line" />
                  <span className="preview-task-line short" />
                </div>
              </div>
              <div className="preview-footer">
                <span>Meetings</span>
                <span>Activity</span>
                <span>Team access</span>
              </div>
            </div>
            <div className="floating-badge">
              <span className="badge-dot" />
              One connected workflow
            </div>
          </div>
        </section>

        <section className="feature-section" id="features">
          <div className="section-heading">
            <p className="eyebrow">BUILT FOR COLLABORATIVE DELIVERY</p>
            <h2>Everything your team needs to stay in sync.</h2>
          </div>
          <div className="feature-grid">
            {features.map((feature) => (
              <article className="feature-card" key={feature.title}>
                <span aria-hidden="true" className="feature-mark" />
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <Link className="brand" to="/">
          <span className="brand-mark">S</span>
          SprintSync
        </Link>
        <span>Plan clearly. Deliver together.</span>
      </footer>
    </div>
  );
}

export default LandingPage;
