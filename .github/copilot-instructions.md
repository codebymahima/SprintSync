
# SprintSync — GitHub Copilot Instructions

## Project Context
SprintSync is a multi-tenant, role-based project management and Scrum collaboration platform.

Technology:
- Frontend: React.js, Vite, React Router
- Backend: Node.js, Express.js
- Database: MongoDB with Mongoose
- Authentication: JWT and bcrypt
- API: REST
- Architecture: Modular Monolith

Hierarchy:
Platform → Company Workspace → Projects → Project Members → Tasks and Sprints.

## Coding Rules
1. Use JavaScript unless explicitly approved otherwise.
2. Follow the existing folder structure and architecture.
3. Keep controllers thin; put business logic in services.
4. Use Mongoose for database operations.
5. Use async/await consistently.
6. Validate all incoming data.
7. Use centralized error handling.
8. Avoid unnecessary dependencies.
9. Never expose secrets or commit .env files.
10. Do not modify unrelated files or silently change requirements.

## Security Rules
1. Backend is the authority for authentication and authorization.
2. Never trust roles or permissions sent by the frontend.
3. Enforce tenant isolation in every protected query.
4. Workspace membership does not automatically grant project membership.
5. Workspace Admin does not automatically become a Project Member.
6. Project membership must belong to the same workspace as its project.
7. Require active workspace membership for project access.
8. Prevent privilege escalation and cross-workspace data access.

## Development Rules
- Implement one module at a time.
- Define models, API contracts, validation, authorization, tests and documentation.
- Test authentication failures and access-control failures.
- Do not generate the entire application in one prompt.
- Do not assume a file or feature exists without verifying it.
