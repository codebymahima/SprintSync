# SprintSync Deployment Guide

This guide prepares a deployment using MongoDB Atlas, Render (Express API), and
Vercel (React/Vite SPA). The repository does not create hosting accounts,
databases, paid resources, or deployments.

## Configuration included

- [render.yaml](../render.yaml) declares the backend service root, `npm ci`,
  `npm start`, environment variables, and `/api/v1/health` readiness path.
  Auto-deploy is disabled in the Blueprint.
- [frontend/vercel.json](../frontend/vercel.json) rewrites browser routes to
  `index.html`, so React Router routes survive refresh and direct navigation.
- Both apps declare Node.js `>=22.12.0` in their package manifests.

## 1. Prepare MongoDB Atlas

1. Use an Atlas cluster with replica-set/transaction support.
2. Create a dedicated database user with only the permissions the app needs.
3. Configure Atlas Network Access to allow the backend host's documented
   outbound IP ranges. Avoid `0.0.0.0/0` for a production database.
4. Copy the Atlas connection URI into the Render secret setting for
   `MONGODB_URI`. URL-encode reserved characters in credentials. Do not put the
   URI in source control, frontend variables, or logs.

## 2. Deploy the backend to Render

1. Import the repository into Render and use the root `render.yaml` Blueprint.
   The service root is `backend/`; build is `npm ci`; start is `npm start`.
2. In the service environment, set:
   - `NODE_ENV=production`
   - `MONGODB_URI` — the Atlas URI (secret).
   - `JWT_ACCESS_SECRET` — generate a new random value of at least 32 bytes;
     do not reuse the example placeholder or a development secret.
   - `CLIENT_ORIGIN` — the exact deployed Vercel origin, e.g.
     `https://your-app.vercel.app`, with no path or trailing slash. Multiple
     explicit origins may be comma-separated; do not use `*`.
   - `WORKSPACE_INVITATION_EXPIRY_DAYS=7` is optional (positive integer).
   Generate the JWT secret locally with Node.js, then enter it directly in
   Render's secret setting (do not save it in the repository):

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
   ```

3. Render supplies `PORT`; the server binds to it. Do not set a fixed port in
   the service settings. The API trusts one Render ingress proxy hop for
   client-IP-based rate limiting; change this only if the hosting proxy
   topology changes.
4. Deploy manually after reviewing the environment. The startup guard rejects
   malformed MongoDB URLs, missing/short/example JWT secrets, invalid ports,
   and non-HTTPS production origins without printing their values.
5. Confirm the service reports healthy at `/api/v1/health` before configuring
   the frontend.

## 3. Deploy the frontend to Vercel

1. Import the same repository and set the Vercel project root directory to
   `frontend`.
2. Use `npm run build` as the build command and `dist` as the output directory.
   The included `vercel.json` provides SPA fallback rewrites.
3. Set `VITE_API_URL` in the Vercel Production environment to the full backend
   API base, such as `https://your-api.onrender.com/api/v1`. It is a public
   URL, not a secret. The value is embedded at build time; rebuild after
   changing it.
4. Deploy the frontend, then set the exact resulting Vercel origin in the
   backend's `CLIENT_ORIGIN` and redeploy/restart the backend.

The production refresh cookie is `HttpOnly`, `Secure`, and `SameSite=None` so
credentialed requests work between the separately hosted frontend and API.
The backend's CORS allowlist must exactly match the browser's frontend origin.
If a custom frontend domain is used, add that exact HTTPS origin as well.

## 4. Environment variables

| Service | Variable | Required | Notes |
|---|---|---:|---|
| Backend | `NODE_ENV` | Yes | Set to `production`. |
| Backend | `PORT` | Host-provided | Render supplies it; local default is `5000`. |
| Backend | `MONGODB_URI` | Yes | Atlas connection URI; keep secret. |
| Backend | `JWT_ACCESS_SECRET` | Yes | Random, at least 32 bytes; keep secret. |
| Backend | `CLIENT_ORIGIN` | Yes | Exact HTTPS frontend origin(s), comma-separated if needed. |
| Backend | `WORKSPACE_INVITATION_EXPIRY_DAYS` | No | Positive integer; defaults to `7`. |
| Frontend build | `VITE_API_URL` | Yes | Public API base ending `/api/v1`. |

`WORKSPACE_TEST_MONGODB_URI` is for isolated backend tests only and must never
point to production. Do not set secrets as `VITE_*` variables: Vite publishes
them in the browser bundle.

## 5. Production smoke-test checklist

After both services are deployed:

- [ ] `GET https://<api-host>/api/v1/health` returns `200`, `success: true`, and
      `database: "connected"`.
- [ ] An API request with the configured frontend `Origin` receives the
      expected `Access-Control-Allow-Origin` and
      `Access-Control-Allow-Credentials: true`; an unconfigured origin does
      not receive CORS permission.
- [ ] Browser network requests target the configured `VITE_API_URL`, not
      `localhost`.
- [ ] Register/login in a test account; verify the refresh cookie is
      HttpOnly, Secure, and SameSite=None, and refresh/logout work.
- [ ] Verify protected workspace/project pages, permissions, and a
      representative task read/write using non-production test data first.
- [ ] Reload `/login`, `/app`, and a nested project route directly; the SPA
      fallback should serve the application.
- [ ] Confirm backend logs contain no credentials, token values, or full
      connection URI.

Do not use the production database for destructive integration tests.

## Common deployment errors

- **Health returns 503:** the API is alive but MongoDB is disconnected. Verify
  the Atlas URI, database user, encoded credentials, network allowlist, and
  Atlas cluster state.
- **Startup says configuration is invalid:** set the required variables in
  Render, use a real random 32-byte-or-longer JWT secret, and use only exact
  HTTPS frontend origins. Do not copy the `.env.example` secret placeholder.
- **CORS/network errors:** `CLIENT_ORIGIN` must exactly match the browser
  origin (including scheme and hostname, without a path); allow credentials
  are enabled, but wildcard origins are not supported.
- **Refresh/login does not persist:** verify HTTPS on both services and the
  production cookie attributes `SameSite=None; Secure`; ensure frontend fetches
  include credentials.
- **Frontend calls localhost or returns HTML for API requests:** set
  `VITE_API_URL` to the backend URL ending in `/api/v1`, then rebuild. Do not
  use the frontend host for the API base.
- **Nested frontend route returns 404:** confirm Vercel's project root is
  `frontend` and the SPA rewrite configuration is included.
- **Transactions fail:** use an Atlas replica set or another replica-set /
  mongos deployment; standalone MongoDB does not support these workflows.
- **Requests fail after changing environment settings:** redeploy/restart the
  backend; Vite environment changes require a new frontend build.
