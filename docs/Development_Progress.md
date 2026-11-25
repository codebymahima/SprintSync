# SprintSync — Development Progress & Handover

**Document Version:** 1.0  
**Last Updated:** 26 November 2026  
**Project Status:** Initial Setup Complete | Backend Foundation In Progress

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

**Status: In Progress**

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

**Pending:** Verify the endpoint response through a browser or Postman.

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
| Health endpoint | Implemented, testing pending |
| Centralized error handling | Implemented |
| API versioning | Initial `/api/v1` route structure created |
| Authentication | Not started |
| User model | Not started |
| Workspace module | Not started |
| Project module | Not started |

---

## 6. Immediate Next Steps

### Remaining Phase 1 tasks

1. [ ] Test `GET /api/v1/health`.
2. [ ] Test root endpoint `GET /`.
3. [ ] Test unknown route and verify 404 response.
4. [ ] Verify centralized error handling.
5. [ ] Verify `.env` is ignored by Git.
6. [ ] Create and commit today's development checkpoint.

### Phase 2 — Authentication Module

Planned implementation:

- User model.
- User registration.
- User login.
- Password hashing using bcrypt.
- JWT access-token generation.
- Authentication middleware.
- Protected routes.
- Input validation.
- Authentication error handling.
- API testing through Postman.

Authentication and refresh-token design must follow the approved architecture baseline.

### Future development modules

1. Authentication and Users
2. Company Workspaces
3. Workspace Memberships
4. Workspace Invitations and Join Requests
5. Projects
6. Project Memberships and Invitations
7. Product Backlog
8. Tasks
9. Sprints
10. Meetings and Standups
11. Notifications
12. Activity Logs
13. Dashboards
14. Frontend integration
15. Testing, security hardening and deployment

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

**Last verified milestone:** MongoDB Atlas connection successfully established from the SprintSync Express backend using Mongoose on 26 November 2026.

**Next action:** Complete Phase 1 endpoint and middleware testing, then proceed to the Authentication module.
