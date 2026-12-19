# SprintSync Architecture

## System overview

SprintSync is a modular monolith with two separately deployed applications:

```text
Browser
  └── React + Vite SPA ── HTTPS / JSON / credentialed fetch ──┐
                                                               ▼
                                                   Express REST API
                                                     /api/v1/*
                                                               │
                                                               ▼
                                                   Mongoose / MongoDB
```

The frontend is a static single-page application. It calls the backend API
using `VITE_API_URL`, includes credentials for the HttpOnly refresh cookie,
and sends the short-lived access token as a bearer token. The backend is the
authority for identity, capabilities, tenant boundaries, and all persisted
state. The backend connects to MongoDB before opening its HTTP listener.

## Repository and backend modules

`frontend/` contains React route definitions, pages, feature components, shared
authentication/API utilities, and design tokens. `backend/src/app.js` composes
middleware and mounts feature routers; `server.js` loads environment
configuration, validates production settings, connects MongoDB, and starts the
HTTP server. `backend/src/middleware/` contains centralized 404 and error
responses, while `backend/src/config/` holds database and environment setup.
In production the API trusts one reverse-proxy hop so Express rate limits use
the client IP forwarded by the hosting ingress.

Backend features live in `backend/src/modules/<feature>/`. A typical module
separates routes, request validation/middleware, controllers, services, and
Mongoose models. Routes enforce authentication/capabilities and delegate
business operations; services own business logic and database transactions.

## Data model and hierarchy

The main tenant hierarchy is:

```text
User
  └── WorkspaceMembership ── Workspace
                                └── Project
                                      ├── ProjectMembership ── User
                                      ├── Task ── optional Sprint
                                      ├── Meeting ── MeetingUpdate ── User
                                      ├── ActivityLog
                                      └── Notification ── recipient User
```

Key models and relationships:

- `User` is a global account. `AuthSession` references a user and stores only a
  hash of its refresh token.
- `Workspace` references its owner. `WorkspaceMembership` is the explicit
  many-to-many link between users and workspaces, including workspace role,
  active status, and optional employee ID.
- Workspace invitations and join requests reference the workspace and relevant
  users; tokens/codes are stored as hashes.
- `Project` belongs to one workspace. `ProjectMembership` references the
  workspace, project, and user, and carries project roles/status. Project
  invitations do not implicitly add workspace or project membership.
- `Task` belongs to a project, may reference a sprint and assignee/reporter, and
  receives a project-local key. `Sprint` belongs to a project; each task has at
  most one nullable sprint reference.
- `Meeting` belongs to a project. `MeetingUpdate` belongs to a meeting/project
  and user; a unique meeting/user index limits each participant to one update.
- `ActivityLog` records project/workspace, actor, action, affected entity,
  minimal metadata, timestamp, and an idempotency key. It is append-only.
- `Notification` belongs to a recipient and workspace, optionally a project,
  with read state and a deduplication key.

## Authentication and authorization

Registration/login issue a 15-minute signed access token and an opaque refresh
token in an HttpOnly cookie. MongoDB stores only the refresh-token hash.
Refresh rotates the token, with a rolling seven-day expiry and a 30-day
absolute session lifetime. Production cookies use `SameSite=None; Secure` for
the separately hosted frontend/API; local cookies use `SameSite=Lax`.

Protected API requests authenticate the bearer token and resolve the actor
from its subject/session. Routes and services ignore client-supplied actor,
owner, role, or tenant IDs as authority. Capability checks use active
workspace and project memberships. Workspace membership—including workspace
OWNER/ADMIN—does not automatically grant private project access or project
membership.

## Tenant isolation

Workspace-scoped queries constrain records by the workspace in the authenticated
actor's active membership. Project operations additionally verify that the
project belongs to the requested workspace and that the caller has an active
membership in that project. Related records such as tasks, sprints, meetings,
and activity are scoped through the project. Assignment/invitation targets are
validated against the same workspace and project constraints. Mutations that
must remain atomic use MongoDB transactions, so production and integration
databases must support transactions (Atlas replica sets do).

## Activity and notification flow

Business services perform the operation and create its activity entry in the
same transaction where supported. Unique operation keys make retried activity
writes idempotent. There are no activity update/delete endpoints, and model
middleware rejects mutation queries. Standup activity omits update content and
is visible only to authorized meeting facilitators.

Notifications are created by trusted services for specific recipients (for
example, a newly added project member or a task assignee). Unique dedupe keys
prevent repeated processing from creating duplicates; actors are not notified
about their own actions. Notification APIs always scope reads and read-state
changes to the authenticated recipient. The frontend polls unread counts while
authenticated; there is no WebSocket, message queue, email, or push provider.

## Deployment topology

The recommended topology is MongoDB Atlas, a Render Node web service for
`backend/`, and Vercel static hosting rooted at `frontend/`. The frontend
communicates directly with the API over HTTPS; the backend allowlists explicit
frontend origins with credentialed CORS. See [Deployment](Deployment.md) for
environment setup, SPA fallback, and smoke checks.
