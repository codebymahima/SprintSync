# SprintSync

SprintSync is a multi-tenant Scrum and project-management application for
workspaces, project teams, product backlogs, sprints, meetings, notifications,
and project activity.

## Features

- Account registration, login, short-lived JWT access tokens, and rotating
  HttpOnly refresh sessions.
- Workspaces, membership roles, invitations, join codes, and join requests.
- Projects with independent project membership and capability-based access.
- Product backlog, task assignment/status, and sprint planning/lifecycle.
- Project meetings, private standup updates, in-app notifications, and an
  append-only project activity feed.
- React application with workspace/project dashboards and a Scrum board.

## Technology

- Frontend: React, Vite, React Router.
- Backend: Node.js, Express 5, Mongoose.
- Database: MongoDB (MongoDB Atlas recommended).
- Authentication: JWT access tokens, hashed refresh sessions, bcrypt.
- Tests: Node's built-in test runner and Vitest/Testing Library.

## Architecture

The repository contains two independently installed applications:

- `backend/` — versioned Express API, feature-based modules, Mongoose models,
  authentication, authorization, and database connection.
- `frontend/` — Vite single-page application, route/page components, shared
  authentication/API utilities, and styling.
- `docs/` — API reference, architecture, development progress, and deployment.

See [Architecture](docs/Architecture.md) for the module boundaries, data
relationships, authentication, and tenant-isolation flow.

## Prerequisites

- Node.js 22.12.0 or newer (both package manifests declare this requirement).
- npm.
- MongoDB Atlas or a local MongoDB replica set. Transactional workflows need a
  replica-set-capable MongoDB deployment.

## Local setup

Install dependencies independently:

```powershell
Set-Location 'C:\path\to\SprintSync\backend'
npm ci

Set-Location 'C:\path\to\SprintSync\frontend'
npm ci
```

Create local environment files without replacing existing files:

```powershell
Set-Location 'C:\path\to\SprintSync'
if (-not (Test-Path 'backend\.env')) {
  Copy-Item 'backend\.env.example' 'backend\.env'
}
if (-not (Test-Path 'frontend\.env')) {
  Copy-Item 'frontend\.env.example' 'frontend\.env'
}
```

Edit `backend/.env` with a MongoDB URI and a private random
`JWT_ACCESS_SECRET` of at least 32 bytes. Keep credentials only in ignored
local `.env` files or the hosting provider's secret environment settings.
`CLIENT_ORIGIN` is the exact frontend origin (scheme and host, no path or
trailing slash). For local development, the example values use port 5000 for
the API and port 5173 for Vite.

Start each application in its own PowerShell terminal:

```powershell
Set-Location 'C:\path\to\SprintSync\backend'
npm run dev
```

```powershell
Set-Location 'C:\path\to\SprintSync\frontend'
npm run dev
```

Open the Vite URL printed in the frontend terminal. The backend health endpoint
is `http://localhost:5000/api/v1/health`; it returns `200` only when MongoDB is
connected and `503` otherwise.

## Tests and checks

```powershell
Set-Location 'C:\path\to\SprintSync\backend'
npm test

Set-Location 'C:\path\to\SprintSync\frontend'
npm test
npm run lint
npm run build
```

The backend integration suite uses only
`WORKSPACE_TEST_MONGODB_URI`, a dedicated test database whose database name
starts with `sprints_sync_phase3_test_`. It does not fall back to `MONGODB_URI`.
Configure it only with an isolated test database before expecting the
database-backed scenarios to run. No production URI should be used for tests.

## Production builds

Build the static frontend with `npm run build` in `frontend/`; Vite writes
production assets to `frontend/dist/`.

Run the API with `npm start` in `backend/`. The backend connects to MongoDB
before accepting traffic and uses the hosting provider's `PORT`. Production
startup validates the MongoDB URI, a non-placeholder 32-byte JWT secret, and
explicit HTTPS `CLIENT_ORIGIN` values. The health endpoint is suitable as a
readiness check.

## Deployment

The suggested deployment uses MongoDB Atlas, Render for the API, and Vercel
for the static frontend. No service is created or published by this repository.
See the step-by-step [Deployment guide](docs/Deployment.md); the repo includes
a Render Blueprint at [render.yaml](render.yaml) and SPA rewrites at
[frontend/vercel.json](frontend/vercel.json).

Required production settings:

- Backend: `NODE_ENV=production`, `MONGODB_URI`, `JWT_ACCESS_SECRET`,
  `CLIENT_ORIGIN`; Render supplies `PORT`. Invitation expiry optionally uses
  `WORKSPACE_INVITATION_EXPIRY_DAYS` (positive integer, default `7`).
- Frontend build: `VITE_API_URL`, the full backend API base URL ending in
  `/api/v1`.

Never commit `.env` files or put secrets in Vite variables; `VITE_*` values are
embedded in public browser assets.
