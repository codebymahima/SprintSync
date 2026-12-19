import assert from "node:assert/strict";
import { after, before, test } from "node:test";

process.env.NODE_ENV = "production";
process.env.CLIENT_ORIGIN = "https://frontend.example";

const { default: app } = await import("./app.js");
let server;
let baseUrl;

before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test("serves API greeting and MongoDB-aware health responses", async () => {
  const greeting = await fetch(`${baseUrl}/`);
  assert.equal(greeting.status, 200);
  assert.deepEqual(await greeting.json(), {
    success: true,
    message: "Welcome to SprintSync API",
  });

  const health = await fetch(`${baseUrl}/api/v1/health`, {
    headers: { Origin: "https://frontend.example" },
  });
  assert.equal(health.status, 503);
  const healthPayload = await health.json();
  assert.equal(healthPayload.success, false);
  assert.equal(healthPayload.message, "Database connection unavailable");
  assert.equal(healthPayload.database, "disconnected");
  assert.ok(Number.isFinite(Date.parse(healthPayload.timestamp)));
  assert.equal(
    health.headers.get("access-control-allow-origin"),
    "https://frontend.example",
  );
  assert.equal(
    health.headers.get("access-control-allow-credentials"),
    "true",
  );
});

test("rejects unlisted production origins and trusts the configured proxy hop", async () => {
  assert.equal(app.get("trust proxy"), 1);
  const response = await fetch(`${baseUrl}/api/v1/health`, {
    headers: { Origin: "https://unlisted.example" },
  });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
});

test("uses the forwarded client IP for production authentication rate limits", async () => {
  const statuses = [];
  for (let attempt = 0; attempt < 11; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: {
        Origin: "https://frontend.example",
        "X-Forwarded-For": "203.0.113.25",
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    statuses.push(response.status);
  }

  assert.equal(statuses[10], 429);
  assert.equal(statuses.slice(0, 10).includes(500), false);
});
