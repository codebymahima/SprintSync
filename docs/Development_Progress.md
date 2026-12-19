# SprintSync — Development Progress & Handover

**Document Version:** 1.2
**Last Updated:** 20 December 2026
**Project Status:** Phases 0-7 Implemented | Database Integration Verification Pending

---

## 1. Project Overview

SprintSync is a multi-tenant, role-based project management and Scrum collaboration platform.

It is designed to help organizations manage workspaces, projects, project members, product backlogs, tasks, sprints, meetings, notifications and activity logs.

### Core hierarchy

SprintSync Platform → Company Workspace → Projects → Project Members → Tasks and Sprints

### Important architectural rules

- Workspace membership does not automatically grant project membership.
- Workspace Admin does not automatically become a Project Manager or project member.
- Project membership must belong to the same workspace as the project.
- Active workspace membership is required for project access.
- Backend is the final authority for authorization and permissions.
- All protected database queries must respect tenant boundaries.
- Frontend role information must never be trusted as the source of authorization.

**Source of truth:** SprintSync Project Handover PDF, Version 2.1 — Approved Architecture Baseline.

---

## 2. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React.js |
| Frontend tooling | Vite |
| Routing | React Router |
| Backend | Node.js |
| Backend framework | Express.js |
| Database | MongoDB Atlas |
| ODM | Mongoose |
| Authentication | JWT |
| Password hashing | bcrypt |
| API architecture | REST API |
| API testing | Postman |
| Version control | Git and GitHub |
| Development assistance | GitHub Copilot |

### Module system

The backend uses **ES Modules (ESM)**.

- `import` instead of `require()`
- `export default` / named exports instead of `module.exports`
- Local module imports explicitly include `.js` extensions.
- `backend/package.json` retains `"type": "module"`.

Do not mix CommonJS and ES Modules syntax in backend files.

---

## 3. Repository Structure

Current project structure:

```text
SprintSync/
│
├── .github/
│   └── copilot-instructions.md
│
├── backend/
│   ├── src/
│   │   ├── config/
│   │   │   └── db.js
│   │   │
│   │   ├── middleware/
│   │   │   ├── errorHandler.js
│   │   │   └── notFound.js
│   │   │
│   │   ├── routes/
│   │   │   └── health.routes.js
│   │   │
│   │   ├── app.js
│   │   └── server.js
│   │
│   ├── .env
│   ├── package.json
│   └── package-lock.json
│
├── frontend/
│   ├── public/
│   ├── src/
│   ├── index.html
│   ├── package.json
│   └── ...
│
├── .gitignore
└── docs/
    └── DEVELOPMENT_PROGRESS.md
```

Note: The `.env` file is local configuration and must never be committed to GitHub.

---

## 4. Work Completed

### Phase 0 — Project Initialization

**Status: Completed**

- [x] Node.js installed and verified.
- [x] npm installed and verified.
- [x] Git installed and verified.
- [x] GitHub repository created.
- [x] Repository cloned locally.
- [x] Root project structure created.
- [x] Backend initialized using `npm init`.
- [x] Frontend initialized using Vite React template.
- [x] Backend dependencies installed.
- [x] Frontend dependencies installed.
- [x] Root `.gitignore` configured.
- [x] GitHub Copilot project instructions created.
- [x] Backend development scripts configured.

### Backend dependencies installed

Production dependencies:

- express
- mongoose
- dotenv
- cors

Development dependency:

- nodemon

### Backend scripts

Configured in `backend/package.json`:

```json
{
  "scripts": {
    "start": "node src/server.js",
    "dev": "nodemon src/server.js"
  }
}
```

The backend uses `src/server.js` as its entry point.

---

### Phase 1 — Backend Foundation and Database Setup

**Status: Completed**

#### 1. Express application

File: `backend/src/app.js`

Implemented:

- Express application initialization.
- CORS middleware.
- JSON request-body parsing.
- Root welcome endpoint.
- Health-check route registration.
- Not-found middleware registration.
- Centralized error-handler registration.

Root endpoint:

```http
GET /
```

Expected response:

```json
{
  "success": true,
  "message": "Welcome to SprintSync API"
}
```

#### 2. Backend server

File: `backend/src/server.js`

Implemented:

- Environment variable loading using dotenv.
- Express application import.
- MongoDB connection initialization.
- Server starts after successful database connection.
- Startup error handling.

Port configuration:

```env
PORT=5000
```

#### 3. MongoDB Atlas setup

**Status: Connected successfully**

Completed:

- [x] MongoDB Atlas organization already available.
- [x] SprintSync project created in Atlas.
- [x] Dedicated application database user created.
- [x] Database user configured with `readWrite` access to the SprintSync database.
- [x] Existing IP access configuration available.
- [x] Atlas cluster created.
- [x] Cluster connected through VS Code.
- [x] MongoDB connection URI configured in backend environment variables.
- [x] Mongoose connection successfully established from the Express backend.

Database name:

`SprintSync`

Cluster:

`SprintSyncCluster`

Application database username:

`sprintSyncApp`

The application database user's password must remain private.

#### 4. Environment configuration

File: `backend/.env`

Expected structure:

```env
PORT=5000
MONGODB_URI=mongodb+srv://USERNAME:PASSWORD@CLUSTER_HOST/SprintSync?retryWrites=true&w=majority
```

The actual connection URI must contain the real Atlas credentials and cluster hostname.

Security rules:

- Never commit `.env`.
- Never expose database credentials in screenshots, documentation or GitHub.
- Keep `.env` excluded through `.gitignore`.
- Use environment variables for deployment configuration.

#### 5. MongoDB DNS resolution issue and fix

An initial connection attempt failed with:

```text
querySrv ECONNREFUSED
_mongodb._tcp.cluster0.nqezy9e.mongodb.net
```

Investigation:

- Windows `nslookup` successfully resolved the Atlas SRV records.
- Node.js `dns.resolveSrv()` initially failed.
- Explicitly setting public DNS resolvers in Node.js allowed SRV records to resolve successfully.

Current implementation in `backend/src/config/db.js`:

```javascript
import dns from "node:dns";
import mongoose from "mongoose";

dns.setServers(["8.8.8.8", "1.1.1.1"]);

const connectDB = async () => {
  const mongoURI = process.env.MONGODB_URI;

  if (!mongoURI) {
    throw new Error("MONGODB_URI is missing in environment variables");
  }

  const connection = await mongoose.connect(mongoURI);

  console.log(`MongoDB connected: ${connection.connection.host}`);
};

export default connectDB;
```

This is a development environment workaround for the observed DNS resolution issue. Reassess it for deployment and environments where custom DNS settings or outbound DNS access are restricted.

#### 6. Health-check endpoint

File: `backend/src/routes/health.routes.js`

Implemented:

```http
GET /api/v1/health
```

The endpoint checks Mongoose connection state and returns:

- API health status.
- Database connection status.
- Current timestamp.

Verified during repository preflight: root endpoint returned `200`, health
returned `200` with the database connected, and an unknown route returned
`404`.

#### 7. Error handling

Files:

- `backend/src/middleware/notFound.js`
- `backend/src/middleware/errorHandler.js`

Implemented:

- Unknown routes are passed to centralized error handling.
- Error responses use JSON.
- Appropriate HTTP status codes are returned.

---

## 5. Current Development Status

### SRS v2.1 phase status

| Phase | Scope | Status |
|---|---|---|
| 0 | Repository and project setup | Complete |
| 1 | Backend foundation and database | Complete |
| 2 | Authentication and user management | Implemented; user reports manual flow verified, auth unit tests passed |
| 3 | Workspace and membership management | Implemented; database integration pending |
| 4 | Workspace onboarding, invitations, and join requests | Implementation in place; isolated database integration verification pending |
| 5 | Project and project membership management | Implementation in place; isolated database integration verification pending |
| 6 | Product backlog and task management | Implementation in place; database integration verification pending |
| 7 | Sprint management | Implemented; database integration verification pending |
| 8 | Meetings and standup updates | Implemented; unit tests pass; database integration skipped because the dedicated test URI is not configured |
| 9 | Notifications and activity logs | Implemented; database integration verification pending |
| 10 | Frontend implementation and integration | Shared dark SaaS shell, workspace/project dashboards, My Tasks, and Scrum board implemented; frontend checks pass |
| 11 | Testing, security, and quality assurance | Backend 65 passed/0 failed/1 skipped; frontend 17 passed; lint/build pass; dedicated MongoDB integration pending |
| 12 | Deployment preparation and documentation | Deployment configuration and project documentation prepared; actual deployment and production database verification remain pending |

| Component | Status |
|---|---|
| GitHub repository | Created |
| Project structure | Completed |
| React + Vite setup | Completed |
| Express setup | Completed |
| ES Modules configuration | Completed |
| Environment configuration | Created |
| MongoDB Atlas cluster | Created |
| Mongoose connection | Successfully connected |
| Health endpoint | Implemented and verified |
| Centralized error handling | Implemented |
| API versioning | Initial `/api/v1` route structure created |
| Authentication | Implemented; manually verified by user, backend unit tests passed |
| User model | Implemented |
| Workspace and onboarding modules | Implemented; dedicated database integration pending |
| Project and ProjectMembership modules | Implemented; database integration pending |
| Task and product backlog module | Implemented; database integration pending |
| Sprint model, lifecycle, planning APIs and Project-page UI | Implemented; database integration pending |
| Meeting and standup APIs, models and Project-page UI | Implemented; database integration pending |
| ActivityLog, notification APIs, and authenticated UI | Implemented; database integration pending |

---

## 6. Immediate Next Steps

### Phase 3 — Workspace and membership management

**Status: Implemented — the latest combined backend suite has 46 passing
tests and one database integration suite skipped because no dedicated test
URI was configured; frontend lint and production build pass.**

Implemented in the current worktree:

- `Workspace` and `WorkspaceMembership` Mongoose models with references,
  lifecycle enums, timestamps, unique slug/membership/employee-ID indexes, and
  query indexes.
- Transactional workspace creation with an active OWNER membership; collision
  retries protect global slug uniqueness.
- Active-membership-scoped workspace listing, details, settings, and paginated
  member directory endpoints.
- Capability-based authorization, role/status validation, owner protection,
  scoped membership updates, removed-history retention, and transaction
  serialization for last-active-admin checks.
- Workspace onboarding, creation form, workspace switcher/details, member
  directory, settings, and owner/admin controls in React.
- Phase 3 validation and authorization unit tests.

Employee IDs are stored on memberships, normalized to uppercase, and unique
only within a workspace. New workspaces start with the original OWNER; the
owner-only recovery action promotes the first active member to ADMIN after
Phase 4 onboarding adds a member. Removed memberships are retained; rejoining
uses the existing membership record and downgrades it to MEMBER. Workspace
creation and membership mutations require MongoDB transaction support.

The backend integration test is opt-in and refuses to run unless
`WORKSPACE_TEST_MONGODB_URI` points to a URI whose database name begins with
`sprints_sync_phase3_test_`. It creates a unique run-specific database and
clears only that database's test collections afterward. It does not read
`backend/.env`.

To run it locally, privately set the test URI (with credentials kept in the
local shell) and run:

```powershell
$env:WORKSPACE_TEST_MONGODB_URI = 'mongodb+srv://<test-user>:<private-password>@<test-cluster>/sprints_sync_phase3_test?retryWrites=true&w=majority'
Set-Location 'C:\Users\YASH AGRAWAL\OneDrive\Documents\SprintSync\backend'
npm test
```

Database-backed registration/authorization and tenant-isolation checks remain
unverified until that command passes. Do not treat Phase 3 as complete until
the integration suite passes.

### Phase 4 — Workspace onboarding

**Status: Implementation in place — backend unit tests pass; the shared
database integration suite remains skipped. Frontend lint and production build
pass. Phase 4 database-backed verification remains pending.**

Implemented:

- Invitation model and APIs for issue/list/revoke/preview/accept, with
  normalized email, MEMBER-only role, random single-use token, hash-only
  persistence, expiry, email-match enforcement, and transactional membership
  creation.
- Optional workspace join-code management and validation; random codes are
  stored as hashes, shown only at creation/regeneration, and rate-limited.
- Join-request submission, own-request status history, paginated admin review,
  approval/rejection/cancellation, employee-ID rechecks, and historical status
  retention.
- Onboarding dashboard forms/statuses, authenticated invitation acceptance,
  manual copyable invitation links, join-code controls, invitation history,
  and join-request review UI.
- API contracts, policy defaults, integration instructions, and focused input,
  model-index, and authorization tests.

Provisional policies implemented: invitations default to seven days and use
`WORKSPACE_INVITATION_EXPIRY_DAYS`; employee IDs are required only when the
workspace requires them; rejected requests have no cooldown; admins may cancel
pending requests; disabling/regenerating codes does not cancel requests.
No email provider was added.

The shared opt-in integration suite requires
`WORKSPACE_TEST_MONGODB_URI` pointing to a dedicated database with a name
starting `sprints_sync_phase3_test_`; it creates a unique database for the run
and cleans only that database's test collections. It does not read `.env`.
Run it from `backend` with `npm test`. Database-backed Phase 4 behavior has not
been verified in this environment because the URI was not configured; do not
claim the integration scenarios passed until the opt-in suite runs successfully.

### Phase 5 — Project management

**Status: Implementation in place — backend unit tests and frontend checks
pass; the database-backed project integration scenarios are part of the
existing opt-in suite and remain unverified without a dedicated test URI.**

Implemented in the current worktree:

- `Project`, `ProjectMembership`, and `ProjectInvitation` models with
  workspace-scoped project keys, one project membership per user/project,
  role arrays, hash-only invitation tokens, timestamps, and query indexes.
- Project creation/list/details/update APIs. The creator receives
  `PROJECT_MANAGER`; workspace members are not auto-added to projects.
- Project member listing, addition/reactivation, role assignment/update, and
  historical removal. Project membership never changes workspace membership.
- Reusable project capabilities: active project members can view private
  project data, Project Managers can update it, and Project Managers or
  workspace OWNER/ADMIN members can use explicit member/invitation
  administration. Workspace administration alone does not grant project
  detail access or project roles.
- Project invitations with secure random tokens, hash-only persistence,
  seven-day default expiry using `WORKSPACE_INVITATION_EXPIRY_DAYS`, explicit
  acceptance, email matching, workspace-membership prerequisite, and manual
  share links.
- Workspace project dashboard, creation form, project detail/member UI,
  invitation management, and authenticated acceptance page.
- Focused validation, permissions, model-index tests and opt-in database
  integration scenarios for tenant boundaries, membership lifecycle, and
  invitation handling.

The supplied Phase 5 requirements were used because the SRS v2.1 file was not
present in the repository. Where the SRS did not specify lifecycle/key
details, projects use `ACTIVE` and terminal `ARCHIVED` statuses, with
workspace-local keys of 2-10 uppercase letters/digits beginning with a
letter. Project Managers may edit project metadata; workspace OWNER/ADMIN
members can manage membership and invitations but cannot read private project
details unless they are project members.

The project integration cases share the dedicated test harness described
above. They have not run because `WORKSPACE_TEST_MONGODB_URI` was not
configured; no database-backed Phase 5 result is claimed.

### Phase 6 — Product backlog and task management

**Status: Implementation in place — backend unit tests and frontend lint/build
pass. The database-backed API integration suite is explicitly skipped with a
reason when `WORKSPACE_TEST_MONGODB_URI` is not configured; database
integration is therefore not verified in this environment.**

Implemented:

- A project-scoped `Task` model with exact type, priority, status, and story
  point enums; nullable `sprintId`; unique project/task-key index; and
  project/sprint/order plus filter indexes.
- Transactional task creation with a project-local `nextTaskNumber`, generated
  `PROJECTKEY-number` task keys, server-derived reporter/project identity, and
  append ordering.
- Paginated product-backlog API with status, priority, type, assignee, and
  title/key search filters; task detail reads/updates; status changes;
  assignment/reassignment; and transactional ordered-block moves with gap
  compaction and project-level locking.
- Capability-based rules: Project Managers and Product Owners may manage
  backlog details, create tasks, assign tasks, and reorder; all active project
  roles may view tasks and update status. Assignments require active project
  and workspace membership. Workspace administration alone grants no task
  access.
- An integrated backlog table in the Project page with search/filters,
  pagination, status and assignment details, task create/edit forms, task
  detail dialogs, status changes, and up/down reorder actions.
- Unit validation/model/index/capability tests and opt-in database-backed API
  cases for task creation, concurrent key generation, filters, assignment,
  status authorization, cross-project isolation, and concurrent/rejected
  reorders.

Phase 6 task keys use the existing `Project.nextTaskNumber` counter and are
unique within a project. Backlog order uses integer gaps; normal moves update
only moved items, while an exhausted gap triggers transactional compaction.
The reorder API moves 1-100 ordered task IDs before an anchor, or to the end
when the anchor is `null`. Tasks created in this phase always have
`sprintId: null`; Phase 7 provides separate sprint planning APIs to manage
that reference transactionally.

The supplied Phase 6 requirements were used because the referenced SRS v2.1
document is not present in the repository. The opt-in database suite requires
`WORKSPACE_TEST_MONGODB_URI` to point to a dedicated database prefixed with
`sprints_sync_phase3_test_`; each run uses a unique database. In this
environment that variable is not configured, so the suite is skipped with an
explicit reason. Do not treat Phase 6 database integration as verified until
the suite runs successfully against that dedicated test database.

### Phase 7 — Sprint management

**Status: Implementation in place — backend unit tests and frontend lint/build
pass. The database-backed API integration suite is explicitly skipped with a
reason when `WORKSPACE_TEST_MONGODB_URI` is not configured; transaction,
database-index, and concurrency behavior are therefore not verified in this
environment.**

Implemented:

- A project-scoped `Sprint` model with validated date ranges, `PLANNED`,
  `ACTIVE`, `COMPLETED`, and `CANCELLED` states, lifecycle timestamps, a
  project/status/date listing index, and a partial unique MongoDB index that
  permits at most one `ACTIVE` sprint per project.
- Versioned APIs to create/list/get/update sprints, start/complete/cancel
  lifecycle actions, list sprint tasks, add/remove backlog tasks, and move
  tasks between planned sprints.
- Capability-based permissions: Project Managers and Product Owners manage
  planned sprints and scope; Project Managers and Scrum Masters control
  lifecycle actions. All access requires active workspace and project
  membership; workspace roles alone do not grant sprint access.
- Transactional project locking for lifecycle and scope operations, validation
  of every task ID, cross-project protections, and consistent backlog-order
  allocation when tasks return from a cancelled sprint.
- Progress summaries computed from actual sprint task statuses, reporting task
  counts separately from story-point totals.
- A responsive Project-page Sprint section for sprint overview/status filters,
  create/edit, backlog selection, planned-sprint move/removal, active task
  status updates, progress, and completion/cancellation confirmation.
- Explicit lifecycle policy: only planned sprint scope can change; cancelling
  a planned sprint returns its tasks to the backlog without status changes;
  completing a sprint keeps all tasks in the completed sprint, including
  incomplete tasks with their existing statuses.
- Unit/model/capability/validation tests and opt-in database-backed API cases
  for lifecycle, scope, progress, project isolation, the partial unique index,
  concurrent task assignment, and concurrent sprint starts.

The Sprint integration cases are included in the existing isolated API suite.
`WORKSPACE_TEST_MONGODB_URI` must point to a dedicated database prefixed with
`sprints_sync_phase3_test_`; it is not configured in this environment, so
database-backed integration and concurrency behavior remain unverified.

### Phase 8 — Meetings and daily standups

**Status: Implementation in place — backend suite: 58 passed, 0 failed, and
1 skipped; frontend lint and production build pass; `git diff --check` passes.
The skipped test is the opt-in database integration suite because
`WORKSPACE_TEST_MONGODB_URI` is not configured. Database-backed meeting,
transaction, unique-index, and concurrency behavior remains unverified.**

Implemented:

- Project-scoped `Meeting` and `MeetingUpdate` models with required-field and
  enum validation, project/schedule listing indexes, a project/meeting update
  index, and a unique `{ meetingId, userId }` index.
- APIs to create/list/get/edit/complete/cancel meetings, submit and edit a
  member's own standup, read a personal update, and list facilitator-visible
  updates and member submission statuses.
- Capability-based permissions: Project Managers and Scrum Masters manage
  meetings and view other members' updates; all active project members can
  view meetings and submit/read their own update. Project and user identities
  come from authenticated server context.
- Transactional project locking, active workspace and project membership
  enforcement, project-scoped update access, and duplicate-key conflict
  handling for concurrent standup submission.
- Responsive Project-page meeting list, meeting detail and facilitator update
  view, personal standup form/editing, and create/edit/lifecycle controls with
  loading, error, success, and empty states.
- Focused model, validation, and capability tests plus opt-in integration
  cases for lifecycle, permissions, project isolation, inactive members,
  duplicate submissions, and concurrent duplicate requests.

The supplied Phase 8 request did not include an SRS file. The implemented
minimal policy is that only scheduled meetings can be edited or transitioned,
and standup submissions/edits are allowed only while scheduled. Completion
and cancellation are terminal; meetings do not change or delete existing
standup records. This policy is documented in the API reference.

### Phase 9 — Notifications and ActivityLog

**Status: MVP implementation in place. Backend: 65 passed, 0 failed, 1
skipped. Frontend: 3 tests passed; lint and production build passed.
`git diff --check` passed. The skipped test is the opt-in isolated MongoDB
integration suite, so database-backed activity, notification-isolation,
transaction, and deduplication behavior remains unverified.**

Implemented:

- Append-only `ActivityLog` model with tenant/project/actor/entity references,
  constrained metadata, chronological project/workspace indexes, and a unique
  operation event key. No update/delete API is exposed; Mongoose mutation
  middleware rejects normal edit/delete queries.
- Transactional activity records for project creation/details/member/role and
  invitation events; task creation/details/assignment/status/sprint scope;
  sprint creation/lifecycle; and meeting creation/details/lifecycle.
- Standup activity records contain no standup text and are visible only to
  Project Managers and Scrum Masters. Other project members do not see these
  records in activity queries.
- Recipient-private `Notification` records, dedupe keys, unread/read indexes,
  recipient-scoped pagination/count/read/read-all APIs, and idempotent read
  updates.
- Notifications for new project members and task assignees/reassignees. Users
  are not notified about their own action. Invitation tokens are not copied
  into persistent notifications; project invitations retain the existing
  one-time manual share flow.
- Authenticated navigation dropdown with unread count and 45-second polling,
  plus a newest-first project Activity feed with pagination/Load More.
- Opt-in isolated database scenarios for event consistency, project and
  recipient access control, failed-operation logging, read idempotency, and
  repeated assignment deduplication.
- Focused frontend tests cover notification read states/actions and polling
  cleanup, plus activity rendering and pagination.

No workspace activity endpoint, WebSockets, email, push, external providers,
or message queue were implemented in Phase 9. Phase 10 UI is documented below;
Phases 11-12 remain out of scope.

### Phase 10 — Frontend completion and SaaS UI redesign

The authenticated workspace and project pages now share a responsive shell,
workspace selector, notification center, profile controls, and contextual
sidebar navigation. A shared CSS-token theme applies the midnight/deep-navy,
slate, violet, and cyan palette across authenticated, public, onboarding, and
authentication screens.

The workspace overview shows project totals and active-project counts from the
existing project API, plus role and workspace context. Project pages use
overview/backlog/board/sprints/meetings/members/activity navigation; the
overview uses existing task, sprint, meeting, and activity APIs. The Scrum
board groups tasks by TODO, IN_PROGRESS, IN_REVIEW, and DONE and updates status
through the existing authorized task API. Backlog, sprint, meeting, project
member, invitation, and workspace administration functions remain available in
their dedicated views. My Tasks aggregates assigned work only across projects
returned by the authenticated user's workspace/project API access; task queries
remain project-scoped and use the authenticated user's ID as the assignee
filter.

Validation: frontend tests **8 passed, 0 failed**; lint and production build
passed; `git diff --check` passed. Browser smoke checks of the public landing
page at 1440px, 768px, and 390px found no horizontal overflow. Authenticated
page browser validation was not available because the backend API was not
running in this environment; API-dependent dashboard data was verified through
frontend tests/build only, not a live authenticated session.

### Phase 11 — Testing and hardening

The current backend unit suite reports **65 passed, 0 failed, 1 skipped**.
The skipped top-level case is the isolated MongoDB API integration suite; its
authorization, tenant isolation, transaction, unique-index, concurrency,
lifecycle, invitation, meeting, activity, and notification scenarios did not
execute without a configured test URI. The test harness requires
`WORKSPACE_TEST_MONGODB_URI` to point to a dedicated database whose configured
name begins with `sprints_sync_phase3_test_`; it replaces that name with a
unique run-specific database and cleans test collections only on that isolated
connection. It never falls back to `MONGODB_URI`.

The integration suite now also exercises registration, login failure/success,
protected user access, refresh-token rotation/replay rejection, logout
revocation, and absence of password/session secrets from public responses.
Workspace invitations and join requests are included in isolated test cleanup.
Frontend tests cover auth form submissions/errors, protected route behavior,
API request/error handling, app navigation/profile, project/task summaries,
notifications, activity, assigned tasks, and auth session/logout state.
Current frontend result: **17
passed, 0 failed**; lint, production build, and `git diff --check` pass.

The dedicated database URI was not present in the environment, and no local
MongoDB/Docker executable was available, so no database-backed behavior is
claimed as verified. Live browser/API testing of authenticated flows remains
pending a configured isolated test database and running backend. Browser
smoke checks of the login page at 1440px, 768px, and 390px found no horizontal
overflow; refresh-session API errors were expected because the backend was not
running.

### Phase 12 — Deployment and documentation

**Status: Deployment preparation complete; not deployed.** The root README,
API reference, architecture guide, and deployment guide describe the existing
implementation and the Render/Vercel/Atlas deployment topology. Render
Blueprint and Vercel SPA routing configuration are included. Backend startup
now validates production MongoDB, JWT secret, port, invitation expiry, and
explicit HTTPS CORS origins; the frontend fails fast in production if
`VITE_API_URL` is unset. Production refresh cookies use `SameSite=None;
Secure` for direct cross-site frontend/API calls.

Verification: backend **73 passed, 0 failed, 1 skipped**; frontend **17
passed, 0 failed**; frontend lint and production build pass. The skipped
backend test is the database integration suite because
`WORKSPACE_TEST_MONGODB_URI` is not configured. Production configuration
guards, API health/CORS behavior, reverse-proxy-aware authentication rate
limits, configured frontend API URL, and SPA deep-link serving were
smoke-tested locally without connecting to MongoDB. No hosting resources were
created. Live production health, MongoDB, authentication cookie, and deployment
smoke checks remain manual until service accounts and production settings are
configured. Phases 3-9 database integration behavior remains unverified until
the dedicated `WORKSPACE_TEST_MONGODB_URI` suite is run.

### Future development modules

1. Dashboards
2. Testing, security hardening and deployment

---

## 7. Development Guidelines

These rules apply throughout SprintSync development.

### Backend code organization

- Keep controllers thin.
- Put business logic in services.
- Use Mongoose models for database interaction.
- Use async/await.
- Validate incoming data.
- Centralize error handling.
- Keep route definitions separate from business logic.
- Avoid unnecessary dependencies.
- Use ES Modules consistently.

### Authorization and security

- Never trust frontend-provided roles.
- Verify permissions on the backend.
- Enforce workspace and project membership constraints.
- Scope protected queries to the correct tenant.
- Prevent cross-workspace data access.
- Prevent privilege escalation.
- Never expose secrets or credentials.

### Implementation workflow

- Implement one module at a time.
- Understand requirements before coding.
- Do not generate the entire application in one step.
- Test each module before moving to the next.
- Include validation and authorization tests.
- Update this document as milestones are completed.
- Avoid changing unrelated code or requirements.

---

## 8. Git Commit History / Milestones

Record meaningful development checkpoints here.

| Date | Milestone | Commit |
|---|---|---|
| 26 Nov 2026 | Initial project setup and backend foundation | Pending |
| 26 Nov 2026 | MongoDB Atlas integration | Current checkpoint pending |

Update this table after each successful milestone commit.

---

## 9. New Chat Handover Instructions

When continuing SprintSync development in a new ChatGPT conversation:

1. Share this document.
2. Share the latest Project Handover PDF (Version 2.1) if available.
3. Share the latest relevant source files or repository context.
4. Mention the latest completed Git commit.
5. Continue from the first pending task; do not recreate completed work.

**Teaching preference:** Explain implementation in practical, beginner-friendly Hinglish. Work step by step, explain what each file does and how files connect, provide exact file paths and commands, and test each milestone before proceeding. Avoid unexplained large code dumps.

---

**Last verified milestone:** The combined backend suite passed (46 passed,
0 failed, 1 skipped); frontend lint and production build passed. The skipped
suite is the opt-in database-backed workspace/onboarding/project/task
integration test.

**Next action:** Set `WORKSPACE_TEST_MONGODB_URI` to a dedicated test database
and run the opt-in workspace/project/task API integration suite before
treating database integration as verified.
