# SprintSync API Reference

This document records the implemented API contracts. The SRS v2.1 remains the
source of truth for requirements; endpoints not listed here are not implemented
yet.

## Base URL

Local development uses `http://localhost:5000/api/v1`. The frontend can override
this with the `VITE_API_URL` environment variable.

Successful JSON responses use this envelope:

```json
{
  "success": true,
  "data": {}
}
```

Errors use `{ "success": false, "message": "..." }`. Password hashes, refresh
tokens, stack traces, and database connection details are not returned.

## Service root

### `GET /`

Public API greeting, not versioned. Returns `200 OK` with
`{ "success": true, "message": "Welcome to SprintSync API" }`.

## Health

### `GET /health`

Full path: `GET /api/v1/health`. Public readiness check; no authentication
required. Returns `200 OK` with `success: true` and `database: "connected"` when
MongoDB is connected. Returns `503 Service Unavailable` with
`success: false` and `database: "disconnected"` otherwise. The response
includes a message and ISO timestamp; it does not expose database credentials
or connection details.

## Authentication and users

### `POST /auth/register`

Creates a global user account without creating a workspace membership.

Request:

```json
{
  "name": "Example User",
  "email": "user@example.com",
  "password": "at-least-eight-characters"
}
```

Success: `201 Created`, with `data.user` and a short-lived `data.accessToken`.
The server also sets an HttpOnly refresh-session cookie.

Validation: name is required and at most 100 characters; email is trimmed,
lowercased, and checked for valid format; password is at least 8 characters and
at most 72 UTF-8 bytes. Additional client fields, including roles and IDs, are
ignored.

### `POST /auth/login`

Authenticates with normalized email and password. Success: `200 OK`, returning
the same user/access-token shape as registration and setting a refresh cookie.
Invalid credentials return the same `401` message regardless of whether the
email exists. Registration and login are rate limited.

### `POST /auth/refresh`

Uses the HttpOnly refresh cookie to rotate the stored refresh-token hash and
return a new access token. Refresh sessions have a 7-day rolling expiry and a
30-day absolute lifetime. Missing, expired, revoked, or invalid sessions return
`401 Unauthorized`.

### `POST /auth/logout`

Revokes the refresh session associated with the cookie and clears it. Returns
`204 No Content`. Access tokens are bound to that session, so revocation also
prevents their further use.

### `GET /auth/me`

Returns the authenticated user's public profile. Requires
`Authorization: Bearer <accessToken>`.

### `GET /users/me`

Alias for the current authenticated user's public profile.

### `PATCH /users/me`

Updates the authenticated user's `name` and/or `avatar`. All other fields,
including account status, verification state, workspace IDs, and roles, are
not accepted as update fields. Requires a bearer access token.

## Session and environment configuration

Set `JWT_ACCESS_SECRET` in the local `backend/.env` to a random value of at
least 32 bytes. `backend/.env.example` documents the required variable names;
it contains placeholders, not usable credentials. Do not copy real values into
the example file or commit `.env`.

The access token is an HS256 JWT with a 15-minute expiry. The refresh token is
an opaque random value: only its SHA-256 hash is stored in MongoDB. The cookie
is HttpOnly and scoped to `/api/v1/auth`. It is SameSite=Lax in local
development and SameSite=None; Secure in production so credentialed requests
work across the separately hosted frontend and API. Production startup
requires an explicit HTTPS `CLIENT_ORIGIN` allowlist, a MongoDB URI, and a
non-placeholder JWT secret with at least 32 bytes. `CLIENT_ORIGIN` may contain
comma-separated exact origins; wildcard origins are not accepted.

Email verification is not required in this initial auth implementation; no
email-delivery infrastructure is configured. User registration never creates
workspace membership.

## Implemented error statuses

- `400 Bad Request`: invalid input.
- `401 Unauthorized`: invalid credentials, token, or session.
- `409 Conflict`: duplicate account email or another unique-field conflict.
- `429 Too Many Requests`: authentication rate limit exceeded.
- `500 Internal Server Error`: unexpected server failure.
- `503 Service Unavailable`: authentication secret is missing or too short.

Project, task, sprint, meeting, activity, and notification endpoints are
documented below.

## Workspaces and memberships

Workspace and membership records reference `User` and `Workspace` documents.
The many-to-many relationship is stored in `WorkspaceMembership`, not as an
unbounded workspace or user array. A membership is unique per
`workspaceId + userId`; removed rows are retained. Workspace slugs are generated
from names, normalized to lowercase ASCII, and globally unique. A collision
gets a numeric suffix, with the unique index as the concurrency guard.

Employee IDs belong to a workspace membership. They are trimmed, uppercased,
and limited to 1-64 letters, digits, dots, underscores or hyphens. Their unique
index is scoped to the workspace and omits null IDs. When employee IDs are
required, the owner must provide one on workspace creation; enabling this
setting later requires IDs for every active member.

All workspace routes require a bearer access token. The server derives the
actor from that token and requires an `ACTIVE` membership for workspace-scoped
reads and writes. Members can view workspace details and the directory.
Owners and admins can update settings and manage eligible memberships. Admins
cannot change the protected original owner. No API in this phase transfers
ownership, adds members, or creates project membership.

### `POST /workspaces`

Create a workspace and its creator's `OWNER` / `ACTIVE` membership atomically
in a MongoDB transaction.

Request:

```json
{
  "name": "Northstar Product",
  "description": "Product delivery workspace",
  "employeeIdRequired": false
}
```

When `employeeIdRequired` is `true`, include `"employeeId": "EMP-104"`. Client
fields such as `ownerId`, `userId`, `workspaceRole`, `status`, and `slug` are
not accepted as authority. Returns `201` with `data.workspace` and
`data.membership`.

The membership response includes its ID, employee ID, role, status, and join
time. The workspace response includes its ID, generated slug, owner ID, status,
employee-ID setting, and timestamps.

### `GET /workspaces`

Return only workspaces where the caller has an `ACTIVE` membership, including
the caller's workspace role and employee ID.

Response: `data.workspaces` is an array of workspace summaries, each with a
`membership` summary for the caller.

### `GET /workspaces/:workspaceId`

Return workspace settings and the caller's membership summary. The workspace
ID must be a valid MongoDB ObjectId and the caller must be an active member.
The response contains `data.workspace` and `data.membership`.

### `PATCH /workspaces/:workspaceId`

Requires `OWNER` or `ADMIN`. Supported fields are `name`, `description`, and
`employeeIdRequired`; owner, role, status, and slug changes are not supported.
Renaming regenerates the slug with collision-safe retries. Setting employee
IDs to required fails with `409` until every active member has an ID.

Example request:

```json
{
  "name": "Northstar Product Group",
  "description": "Updated workspace description",
  "employeeIdRequired": true
}
```

Returns `200` with `data.workspace`.

### `GET /workspaces/:workspaceId/members`

Requires active workspace membership. Supports `page` (default `1`) and
`limit` (default `25`, maximum `100`). Returns member name, email, avatar,
employee ID, workspace role, membership status, joined time, and pagination.
Only selected public User fields are returned.

The response shape is `{ "members": [], "pagination": { "page": 1, "limit": 25, "total": 0, "totalPages": 0 } }` inside `data`.

### `PATCH /workspaces/:workspaceId/members/:membershipId`

Requires `OWNER` or `ADMIN` and a membership belonging to the requested
workspace. The body may contain `workspaceRole` (`MEMBER` or `ADMIN`),
`membershipStatus` (`ACTIVE`, `SUSPENDED`, or `REMOVED`), and/or `employeeId`.
An owner cannot be changed or removed; admins cannot modify the owner.
Removed membership documents are retained and cannot be reactivated through
this endpoint; Phase 4 onboarding will reuse their record when a user rejoins.

Example role update:

```json
{
  "workspaceRole": "ADMIN"
}
```

Returns `200` with `data.membership`. A duplicate employee ID returns `409`;
invalid transitions return `400` or `409`; a caller without an active
membership cannot access the workspace.

Membership management uses a transaction that also writes the workspace
version, serializing concurrent admin changes. The last active `ADMIN` cannot
be demoted, suspended, or removed. If no active admin exists, membership
administration is locked except for an owner promoting an active member to
admin as the recovery action. A new workspace initially has only its protected
owner membership; this recovery path becomes available after a member joins.
Transactions require a MongoDB replica set or mongos (Atlas supports this).

Workspace statuses are `ACTIVE`, `RESTRICTED`, and `ARCHIVED`; this phase
creates workspaces as `ACTIVE` and exposes restricted/archived workspaces as
read-only. No lifecycle transition endpoint is included in Phase 3.

## Workspace onboarding

Phase 4 adds `WorkspaceInvitation` and `WorkspaceJoinRequest`, both referencing
the workspace and user collections. Invitation tokens are generated with
cryptographic randomness; only a SHA-256 token hash is stored. Raw invitation
tokens are returned only from invitation creation. Invitation expiry defaults
to seven days and can be changed with `WORKSPACE_INVITATION_EXPIRY_DAYS`
(positive whole number). No email provider is configured; admins share the
returned link manually.

Workspaces store `joinCodeEnabled` and only a SHA-256 hash of the normalized
join code. Codes are 32 random hexadecimal characters; input is case-insensitive
and ignores spaces/hyphens. Code validation identifies an active workspace but
never grants membership. Disabling or regenerating a code does not alter pending
join requests; regeneration invalidates only the old code for new requests.
Validation is rate limited (10 attempts per IP per 15 minutes); request
submissions have a separate 30-per-IP limit.

Employee IDs are optional unless the target workspace requires them. They are
normalized by the existing membership validator and checked against workspace
memberships when a request is submitted and again transactionally on approval.
Pending requests are unique per workspace/user and per workspace/employee ID.
Rejected or cancelled records remain in history; a rejected user may submit a
new request immediately. Admin cancellation sets `CANCELLED` and reviewer
metadata rather than deleting the request. Invitation and join-request status
lists are paginated; expired invitations are represented as `EXPIRED` in
responses even if their pending record has not needed a background update.

### Invitations

#### `POST /workspaces/:workspaceId/invitations`

Requires an active `OWNER` or `ADMIN` membership. The invited role is always
`MEMBER`; client-provided roles and inviter IDs are ignored.

```json
{ "invitedEmail": "teammate@example.com" }
```

Returns `201` with `data.invitation`, `data.invitationToken`. Save/share the
raw token now; it is not returned from list or subsequent requests. A pending
invitation for the same workspace and normalized email returns `409`.

#### `GET /workspaces/:workspaceId/invitations`

Requires an active workspace `OWNER` or `ADMIN`. Supports `page` (default 1),
`limit` (default 25, max 100), and status filter `PENDING`, `ACCEPTED`,
`REVOKED`, or `EXPIRED`. It never returns `tokenHash`.

#### `POST /workspaces/:workspaceId/invitations/:invitationId/revoke`

Requires an active workspace `OWNER` or `ADMIN`. Only a pending invitation can
be revoked. Returns `200` with the updated invitation.

#### `POST /invitations/workspace/:token/preview`

Requires authentication. Returns minimal workspace information, invited email,
expiry, and `emailMatches`; it does not create membership. This supports a
clear mismatch message and employee-ID form before explicit acceptance.

#### `POST /invitations/workspace/:token/accept`

Requires authentication and explicit user confirmation in the UI. The signed-in
email must match the invited email. Optional request body:

```json
{ "employeeId": "EMP-104" }
```

Returns `200` with workspace and active `MEMBER` membership. Expired, revoked,
accepted, mismatched-email, duplicate-member, and employee-ID conflicts are
rejected. Invitation transition and membership creation/reactivation are
transactional.

### Join codes and requests

#### `PATCH /workspaces/:workspaceId/join-code`

Requires active workspace `OWNER` or `ADMIN`.

```json
{ "action": "ENABLE" }
```

Actions are `ENABLE`, `DISABLE`, and `REGENERATE`. A newly generated code is
returned once as `data.joinCode`; stored hashes are never returned. Enabling a
previously disabled existing code does not reveal it; regenerate to issue a
fresh code.

#### `POST /workspace-join/validate-code`

Requires authentication and is rate limited. Body: `{ "joinCode": "..." }`.
Returns only the active workspace ID/name/slug and its employee-ID requirement.
Invalid/disabled codes return the same unavailable response and do not disclose
workspace details or create membership.

#### `POST /workspace-join/requests`

Requires authentication. Body:

```json
{ "joinCode": "A1B2C3D4E5F6A7B8C9D0E1F2", "employeeId": "EMP-104" }
```

`employeeId` is optional unless required by the workspace. Returns `201` with a
`PENDING` request; no membership is created before approval. An active member,
duplicate pending request, unavailable code, or duplicate employee ID is
rejected.

#### `GET /workspace-join/requests/mine`

Returns the authenticated user's join-request history, including pending,
approved, rejected, and cancelled states, with minimal workspace names.

#### `GET /workspaces/:workspaceId/join-requests`

Requires active workspace `OWNER` or `ADMIN`. Supports `page`, `limit`, and
status filters `PENDING`, `APPROVED`, `REJECTED`, and `CANCELLED`. User and
reviewer responses contain only public name/email/avatar fields.

#### `PATCH /workspaces/:workspaceId/join-requests/:requestId`

Requires active workspace `OWNER` or `ADMIN`. Body:

```json
{ "action": "APPROVE" }
```

Actions are `APPROVE` and `REJECT`; rejection may include an optional
`rejectionReason` up to 500 characters. Approval rechecks workspace status,
membership state, and employee-ID uniqueness in a transaction, then creates
or reactivates a `MEMBER` membership. Rejection preserves the request and
creates no membership. A requester cannot approve their own request.

#### `POST /workspaces/:workspaceId/join-requests/:requestId/cancel`

Requires active workspace `OWNER` or `ADMIN`. Cancels only a pending request,
records reviewer/time, and preserves the request document.

## Projects and project memberships

Phase 5 adds `Project`, `ProjectMembership`, and `ProjectInvitation`. Every
project references exactly one workspace; its key is unique only within that
workspace. Project keys are trimmed, uppercased, begin with a letter, and use
2-10 letters or digits. Project statuses are `ACTIVE` and `ARCHIVED`; archived
projects are read-only and cannot be reactivated through this phase's API.
`nextTaskNumber` starts at 1 and is used by Phase 6 to allocate project-local
task keys atomically.

The project creator receives one active `ProjectMembership` with the
`PROJECT_MANAGER` role. Workspace members are not automatically added.
Membership records have one workspace/project/user tuple, a role array, and
`ACTIVE`, `SUSPENDED`, or `REMOVED` status. Removing a project member preserves
the record and does not change workspace membership; adding a removed member
reactivates that same record.

Project roles are `PROJECT_MANAGER`, `SCRUM_MASTER`, `PRODUCT_OWNER`,
`DEVELOPER`, and `TESTER`. All active project roles can view project details
and the member directory. Only a Project Manager can edit project details.
Project Managers and active workspace `OWNER`/`ADMIN` members can perform
project membership and invitation administration. Workspace administration
does not itself grant project-detail access or a project role. All project
access also requires active membership in the project's workspace.

### `POST /workspaces/:workspaceId/projects`

Requires an active workspace `OWNER` or `ADMIN`. The server derives
`createdBy`, sets status `ACTIVE`, initializes `nextTaskNumber` to 1, and
creates the creator's Project Manager membership transactionally. Client
workspace IDs, creators, roles, and statuses are ignored.

```json
{
  "name": "Apollo Delivery",
  "key": "AP",
  "description": "Optional project description"
}
```

Returns `201` with `data.project` and `data.membership`. Duplicate keys in the
same workspace return `409`; the same key is valid in a different workspace.

### `GET /workspaces/:workspaceId/projects`

Requires active workspace membership. Returns only projects for which the
caller has an active `ProjectMembership`; workspace membership alone returns no
project records. Supports `page` (default 1) and `limit` (default 25, max 100).
Project summaries include the caller's project roles.

### `GET /projects/:projectId`

Requires active workspace and project memberships. Workspace admins who are
not project members receive `403` rather than private project details.
`data.membership.roles` contains the caller's project roles;
`data.permissions` indicates which project operations the caller may use.

### `PATCH /projects/:projectId`

Requires an active Project Manager membership. Supports `name`, `key`,
`description`, or `status: "ARCHIVED"`. Archived projects and projects in
read-only workspaces cannot be changed. Key conflicts return `409`.

### Project members

- `GET /projects/:projectId/members` — active project members can view the
  paginated project directory; workspace `OWNER`/`ADMIN` may also use this
  explicit membership-administration operation. Supports `page`/`limit`.
- `POST /projects/:projectId/members` — Project Manager or active workspace
  `OWNER`/`ADMIN`; body is `{ "userId": "<existing-user-id>", "roles": ["DEVELOPER"] }`.
  The target must have active membership in the same workspace. Existing
  removed records are reactivated, active duplicates return `409`, and
  suspended project records are not silently reactivated.
- `PATCH /projects/:projectId/members/:membershipId` — authorized membership
  manager. Supply `roles` to replace the full role list, or `addRoles` and/or
  `removeRoles` to change individual roles. At least one role must remain.
  `assignedBy` records the authenticated actor.
- `DELETE /projects/:projectId/members/:membershipId` — authorized membership
  manager; marks the project membership `REMOVED` and preserves its history.

Workspace membership roles are never changed by project-member operations.
The Project Manager role cannot be self-assigned through member addition,
role changes, or self-invitation.

### Project invitations

- `POST /projects/:projectId/invitations` — Project Manager or active workspace
  `OWNER`/`ADMIN`; body is `{ "invitedEmail": "person@example.com", "roles": ["DEVELOPER"] }`.
  Returns a raw invitation token once, along with invitation details.
- `GET /projects/:projectId/invitations` — same authorization; paginated,
  optionally filtered by `PENDING`, `ACCEPTED`, `REVOKED`, or `EXPIRED`.
- `POST /projects/:projectId/invitations/:invitationId/revoke` — same
  authorization; revokes a pending invitation.
- `POST /project-invitations/:token/preview` — authenticated; returns minimal
  project/workspace information, invited roles, email-match result, and whether
  the account has active membership in the required workspace. Does not add a
  project member.
- `POST /project-invitations/:token/accept` — authenticated and requires
  explicit confirmation. The account email must match and the user must
  already have active membership in the project's workspace. The role list is
  taken only from the invitation; client roles are ignored. Membership and
  invitation acceptance are transactional.

Project invitations use cryptographically random tokens and store only a
SHA-256 token hash. Their expiry uses the existing
`WORKSPACE_INVITATION_EXPIRY_DAYS` configuration (seven days by default). No
email provider is configured; share links manually. Opening a link alone
never grants project membership. Users without workspace membership must first
complete the existing workspace onboarding flow.

## Product backlog and tasks

Phase 6 adds a `Task` model scoped to exactly one project. `sprintId` is
nullable; `null` identifies a product backlog task. Phase 7 adds the Sprint
model and APIs documented in the following section.

Task types are `USER_STORY`, `TASK`, `BUG`, `TECHNICAL_DEBT`, and `IMPROVEMENT`.
Priorities are `LOW`, `MEDIUM`, `HIGH`, and `CRITICAL`. Statuses are `TODO`,
`IN_PROGRESS`, `IN_REVIEW`, and `DONE`. Story points are `1`, `2`, `3`, `5`,
`8`, or `13`, or `null` when not estimated. Due dates use `YYYY-MM-DD`.
Titles are required and limited to 200 characters; descriptions are limited to
10,000 characters and acceptance criteria to 5,000 characters. Text is
trimmed. Task type, priority, status, story point, due date, and ObjectId
inputs are validated on both the route and Mongoose schema where applicable.

The server generates `taskKey` from the project key and its atomic
`nextTaskNumber` counter (for example `AP-1`). Keys are unique within a
project. The server also derives `projectId`, `reporterId`, `sprintId`, and
`backlogOrder`; client-supplied values for these fields and `taskKey` are not
trusted. Supplying a non-null `sprintId` on task creation is rejected.

All task operations require active workspace and project memberships.
Project Managers and Product Owners can create and edit tasks, assign or
reassign tasks, and reorder the backlog. All active project roles may view
tasks and update their status. Assignees must have active membership in both
the project and its workspace. Workspace OWNER/ADMIN status alone does not
grant project task access. Archived projects and read-only workspaces cannot
be modified.

### `POST /projects/:projectId/tasks`

Requires a Project Manager or Product Owner role. Optional fields default to
`type: "TASK"`, `priority: "MEDIUM"`, `status: "TODO"`, no estimate, no
assignee, no due date, and empty description/acceptance criteria.

```json
{
  "title": "Handle payment retry",
  "description": "Retry a failed payment safely.",
  "type": "BUG",
  "priority": "HIGH",
  "status": "TODO",
  "storyPoints": 5,
  "assigneeId": "0123456789abcdef01234567",
  "dueDate": "2027-01-15",
  "acceptanceCriteria": "A retry never charges the customer twice."
}
```

Returns `201` with `data.task`, including its generated `id`, `projectId`,
`taskKey`, `reporterId`, `backlogOrder`, and populated assignee/reporter
summaries. Creation and task-number allocation are transactional.

### `GET /projects/:projectId/tasks`

Returns paginated backlog tasks only (`sprintId: null`), ordered by
`backlogOrder`. Supports `page` (default `1`), `limit` (default `25`, max
`100`), `status`, `priority`, `type`, `assigneeId`, and `q` (case-insensitive
title or task-key search, max 100 characters). Use `assigneeId=unassigned` to
filter tasks without an assignee. The response is `{ "tasks": [...],
"pagination": {...} }` under `data`.

### `GET /tasks/:taskId`

Returns `{ "task": {...} }` under `data`. A task from another project is not
returned unless the caller is an active member of that task's own project.

### `PATCH /tasks/:taskId`

Requires Project Manager or Product Owner. Accepts one or more of `title`,
`description`, `type`, `priority`, `status`, `storyPoints`, `assigneeId`,
`dueDate`, and `acceptanceCriteria`. This endpoint cannot change task key,
project, sprint, reporter, or backlog order. Assignment changes use the same
active-member validation and transaction as the dedicated assignee endpoint.

### `PATCH /tasks/:taskId/status`

Any active project member may update `status` to one of the four defined
values. Status transitions are not otherwise restricted in Phase 6.

```json
{ "status": "IN_PROGRESS" }
```

### `PATCH /tasks/:taskId/assignee`

Requires Project Manager or Product Owner. Supply an active project member's
`assigneeId`, or `null` to unassign:

```json
{ "assigneeId": "0123456789abcdef01234567" }
```

### `PATCH /projects/:projectId/backlog/reorder`

Requires Project Manager or Product Owner. Moves an ordered block of 1-100
backlog task IDs immediately before `beforeTaskId`; use `null` to move the
block to the end. Every ID must identify a backlog item in this project, and
IDs must be unique.

```json
{
  "taskIds": ["0123456789abcdef01234567"],
  "beforeTaskId": "1123456789abcdef01234567"
}
```

Ordering uses integer gaps for normal moves and a transactional compaction
when a gap is exhausted. Project-level write locking serializes reorders with
task creation and other task mutations. Reorder requests cannot move tasks
between projects or into a sprint.

## Sprint management

Phase 7 adds a `Sprint` model scoped to one project. Its fields are `projectId`,
`name`, `goal`, `startDate`, `endDate`, `status`, `createdBy`, `startedAt`,
`completedAt`, `createdAt`, and `updatedAt`. The status is one of `PLANNED`,
`ACTIVE`, `COMPLETED`, or `CANCELLED`; new sprints always start as `PLANNED`.
Dates are date-only `YYYY-MM-DD` values, and `endDate` must be later than
`startDate`. A project/status/date index supports listing. A partial unique
MongoDB index on `projectId` for `status: "ACTIVE"` enforces at most one active
sprint per project, including concurrent starts.

All sprint access requires active workspace and project memberships.
Project Managers and Product Owners may create/edit planned sprints and manage
planned sprint scope. Project Managers and Scrum Masters may start, complete,
or cancel sprints. All active project members may view sprints and their tasks.
Permissions are server-derived from the project capability system; workspace
administration alone grants no sprint access. Clients cannot supply
`projectId`, `createdBy`, `status`, or actor identity.

Only planned sprints can be edited or have their task scope changed. Starting
sets `startedAt`; dates and goals cannot be edited after start. Only an active
sprint can be completed, which sets `completedAt`. Only planned sprints can be
cancelled. Completed and cancelled sprints are terminal. Sprint lifecycle and
bulk scope changes use transactions and the project write lock.

### `POST /projects/:projectId/sprints`

Requires Project Manager or Product Owner. Request:

```json
{
  "name": "Sprint 1",
  "goal": "Deliver a tested increment",
  "startDate": "2027-01-01",
  "endDate": "2027-01-14"
}
```

`name` is required and limited to 100 characters; `goal` is optional and
limited to 2,000 characters. Returns `201` with `data.sprint`. Invalid dates or
date ranges return `400`.

### `GET /projects/:projectId/sprints`

Returns paginated project sprints sorted by start date. Supports `page`
(default `1`), `limit` (default `25`, max `100`), and optional `status` filter
(`PLANNED`, `ACTIVE`, `COMPLETED`, or `CANCELLED`). The response is
`{ "sprints": [...], "pagination": {...} }` under `data`.

### `GET /sprints/:sprintId`

Returns `{ "sprint": {...}, "progress": {...} }` under `data`. Progress is
computed from current sprint tasks and reports `totalTasks`, `completedTasks`,
`incompleteTasks`, `totalStoryPoints`, `completedStoryPoints`, and
`remainingStoryPoints`. Null story-point estimates contribute zero points.

### `PATCH /sprints/:sprintId`

Requires Project Manager or Product Owner and a `PLANNED` sprint. Accepts one
or more of `name`, `goal`, `startDate`, and `endDate`; lifecycle and identity
fields are ignored. Validation enforces the full date range. No details may be
changed after the sprint starts.

### Sprint lifecycle endpoints

- `POST /sprints/:sprintId/start` — Project Manager or Scrum Master; only a
  planned sprint can start, and the project may not already have an active
  sprint. Sets `startedAt`.
- `POST /sprints/:sprintId/complete` — Project Manager or Scrum Master; only
  an active sprint can complete. Returns the final current progress summary
  and sets `completedAt`.
- `POST /sprints/:sprintId/cancel` — Project Manager or Scrum Master; only a
  planned sprint can be cancelled. Its tasks are returned to the backlog with
  fresh stable order values; their statuses are not changed.

On completion, tasks (including incomplete tasks) remain in the completed
sprint with their existing statuses. They are not automatically marked done or
returned to the backlog. Progress is always calculated from the tasks currently
associated with the sprint and their current statuses.

### Sprint task planning

- `GET /sprints/:sprintId/tasks` — returns paginated sprint tasks, progress,
  and pagination; supports `page` and `limit` (max `100`).
- `POST /sprints/:sprintId/tasks` — Project Manager or Product Owner; body is
  `{ "taskIds": ["<task-id>"] }`. Adds 1-100 unique tasks only from this
  project's Product Backlog (`sprintId: null`).
- `DELETE /sprints/:sprintId/tasks/:taskId` — returns one task from a planned
  sprint to the Product Backlog.
- `DELETE /sprints/:sprintId/tasks` — body is `{ "taskIds": ["<task-id>"] }`;
  atomically returns 1-100 unique tasks from a planned sprint to the backlog.
- `POST /sprints/:targetSprintId/tasks/move` — body is
  `{ "sourceSprintId": "<planned-sprint-id>", "taskIds": ["<task-id>"] }`.
  Moves 1-100 tasks between different planned sprints in the same project.

All bulk requests validate every task ID and operate atomically. Cross-project
tasks, non-backlog tasks added from the backlog, duplicate IDs, and tasks from
active/terminal sprint scopes are rejected. Returned tasks are appended after
the current backlog order; a transactional compaction is used if integer order
capacity is exhausted. A task has one nullable `sprintId`, so it cannot belong
to multiple sprints.

### Phase 3-9 integration test setup

The opt-in backend integration suite, including workspace, onboarding,
project, task, sprint, meeting, standup, activity, and notification scenarios,
requires
`WORKSPACE_TEST_MONGODB_URI` to reference a dedicated MongoDB test database
whose configured database name starts with `sprints_sync_phase3_test_`. Each
run uses a unique database name and cleans only its own collections. The test
does not read `backend/.env`.

```powershell
$env:WORKSPACE_TEST_MONGODB_URI = 'mongodb+srv://<test-user>:<private-password>@<test-cluster>/sprints_sync_phase3_test?retryWrites=true&w=majority'
Set-Location 'C:\Users\YASH AGRAWAL\OneDrive\Documents\SprintSync\backend'
npm test
```

Do not use a production URI. Database-backed integration for Phases 3-9 is not
considered verified until this opt-in suite passes.

## Meetings and daily standups

Phase 8 adds project-scoped `Meeting` records with `projectId`, `title`,
`description`, `scheduledAt`, `createdBy`, `status`, and timestamps. Statuses
are `SCHEDULED`, `COMPLETED`, and `CANCELLED`. Meetings are indexed by project
and schedule, with an additional project/status/schedule index for filtered
listing.

`MeetingUpdate` stores `meetingId`, `projectId`, `userId`, `yesterday`, `today`,
`blockers`, and timestamps. Its unique `{ meetingId, userId }` index enforces
one submission per member per meeting. A project/meeting/time index supports
scoped, paginated reads.

All meeting and update operations require active workspace and project
membership. Workspace membership or workspace ADMIN status alone does not
grant project access. Project Managers and Scrum Masters can manage meetings
and view other members' standup content and submission statuses. Other active
project members can view meetings and their own standup update. The server
derives project, creator, and user identity; client-supplied identity and
status fields are ignored.

The supplied Phase 8 requirements did not include an SRS file, so the following
minimal lifecycle policy is used: only `SCHEDULED` meetings can be edited,
completed, or cancelled; completion and cancellation are terminal. Members may
submit and edit their own update only while the meeting is scheduled. Completed
and cancelled meetings reject new submissions and edits. Lifecycle changes and
standup writes use transactions and the project write lock. Duplicate or
concurrent submissions return `409 Conflict` and cannot create multiple
records.

### Meetings

- `POST /projects/:projectId/meetings` — Project Manager or Scrum Master;
  body requires `title` and timezone-qualified ISO 8601 `scheduledAt`, with
  optional `description`. New meetings are always `SCHEDULED`; project and
  creator IDs are derived by the server.
- `GET /projects/:projectId/meetings` — active project member; supports
  `page` (default 1), `limit` (default 25, max 100), and optional status
  filter. Returns paginated meetings, each with the caller's
  `myUpdateStatus` (`SUBMITTED` or `NOT_SUBMITTED`).
- `GET /meetings/:meetingId` — active project member; returns meeting details
  and the caller's update status. Cross-project access is denied.
- `PATCH /meetings/:meetingId` — Project Manager or Scrum Master; only
  scheduled meetings may be edited. Accepts `title`, `description`, and/or
  timezone-qualified `scheduledAt`.
- `POST /meetings/:meetingId/complete` — Project Manager or Scrum Master;
  only a scheduled meeting can be completed.
- `POST /meetings/:meetingId/cancel` — Project Manager or Scrum Master; only
  a scheduled meeting can be cancelled.

### Standup updates

- `POST /meetings/:meetingId/updates` — active project member; submits the
  authenticated user's update with required `yesterday` and `today`, and
  optional `blockers`. Content fields are trimmed and limited to 5,000
  characters. Duplicate submissions return `409`.
- `GET /meetings/:meetingId/updates` — Project Manager or Scrum Master;
  paginated update content plus active project member submission statuses.
  Supports `page` (default 1) and `limit` (default 25, max 100).
- `GET /meetings/:meetingId/my-update` — active project member; returns only
  that caller's update and submission status.
- `PATCH /meetings/:meetingId/my-update` — active project member; edits only
  the caller's existing update while the meeting is scheduled. Only supplied
  standup fields are changed; identity fields are ignored.

## Project activity and notifications

Phase 9 adds an append-only `ActivityLog` model with `workspaceId`, `projectId`,
`actorId`, `action`, `entityType`, `entityId`, `description`, minimal
allow-listed `metadata`, `eventKey`, and `createdAt`. It has project- and
workspace-scoped newest-first indexes and a unique operation key to prevent
duplicate event records. Activity creation shares the transaction of the
business operation. No activity update or delete API exists; model write
middleware rejects normal update/delete query operations.

Supported events include project creation/details/member/role/invitation
changes; task creation/details/assignment/status/sprint-scope changes; sprint
creation/start/completion/cancellation; and meeting creation/details/lifecycle
changes. Standup submission/edit records contain no standup text or field
values. They are visible only to Project Managers and Scrum Masters, using the
existing `VIEW_MEETING_UPDATES` capability. Other active project members do
not receive standup activity in their feed.

### `GET /projects/:projectId/activities`

Requires active workspace and project membership with the project `VIEW`
capability. Workspace ADMIN status alone does not grant access. Supports
`page` (default 1), `limit` (default 25, max 100), optional `entityType`, and
optional `action` filters. Returns `{ "activities": [...], "pagination": {...} }`
under `data`, newest first. Actor output contains only the public name/avatar.
Requesting `entityType=MEETING_UPDATE` without the facilitator capability
returns `403`. Workspace-level activity listing is not exposed.

Phase 9 adds a recipient-private `Notification` model with `recipientId`,
`workspaceId`, optional `projectId`, `type`, `title`, `message`, optional
`relatedEntityType`/`relatedEntityId`, `isRead`, `readAt`, `createdAt`, and an
internal unique `dedupeKey`. Recipient/time and recipient/read-state indexes
support private listing and unread counts.

In-app notifications are generated for a user newly added to a project and
when a task is assigned or reassigned to them. The acting user is not notified
about their own action. Messages omit other users' private data. Project
invitation tokens are not copied into notifications; invitations continue to
use their existing one-time token/share flow. No broad workspace broadcasts,
email, push, queue, or external provider is used.

Submitting a workspace join request also creates a `WORKSPACE_JOIN_REQUEST`
notification for each active workspace OWNER and ADMIN in the same MongoDB
transaction. The message does not include the requester's email or other
private profile data. The notification points to the workspace's pending
requests view; workspace members without review capability do not receive it.

### Notification endpoints

- `GET /notifications` — authenticated recipient only; supports `page`
  (default 1), `limit` (default 25, max 100), and optional `isRead=true|false`.
  Returns the recipient's notifications newest first and pagination.
- `GET /notifications/unread-count` — returns the authenticated user's
  database-backed unread count.
- `PATCH /notifications/:notificationId/read` — marks only the authenticated
  user's notification read. Repeated requests are idempotent; another user's
  notification is indistinguishable from a missing ID (`404`).
- `PATCH /notifications/read-all` — marks all unread notifications belonging
  to the authenticated user read; repeated calls are safe.

The authenticated application navigation displays a notification dropdown and
unread count. It polls the unread endpoint every 45 seconds; polling is stopped
when the component unmounts and does not run on public pages. The Project page
includes a paginated, newest-first Activity feed with a Load More control.
