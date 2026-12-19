import assert from "node:assert/strict";
import { test } from "node:test";
import { validateEnvironment } from "./environment.js";

const validProductionEnvironment = {
  NODE_ENV: "production",
  PORT: "10000",
  MONGODB_URI: "mongodb+srv://test-user:test-password@cluster.example/app",
  JWT_ACCESS_SECRET: "test-only-secret-that-is-at-least-thirty-two-bytes",
  CLIENT_ORIGIN: "https://sprints-sync.example",
};

test("accepts valid production configuration", () => {
  assert.doesNotThrow(() =>
    validateEnvironment(validProductionEnvironment),
  );
});

test("rejects missing or placeholder production secrets without echoing values", () => {
  for (const secret of [
    undefined,
    "too-short",
    "replace-with-a-random-secret-at-least-32-bytes-long",
  ]) {
    assert.throws(
      () =>
        validateEnvironment({
          ...validProductionEnvironment,
          JWT_ACCESS_SECRET: secret,
        }),
      (error) => {
        assert.match(error.message, /JWT_ACCESS_SECRET/);
        if (secret) {
          assert.equal(error.message.includes(secret), false);
        }
        return true;
      },
    );
  }
});

test("requires explicit HTTPS frontend origins and a MongoDB URI in production", () => {
  for (const CLIENT_ORIGIN of [
    undefined,
    "*",
    "http://localhost:5173",
    "https://sprints-sync.example/path",
  ]) {
    assert.throws(
      () =>
        validateEnvironment({
          ...validProductionEnvironment,
          CLIENT_ORIGIN,
        }),
      /CLIENT_ORIGIN/,
    );
  }

  assert.throws(
    () =>
      validateEnvironment({
        ...validProductionEnvironment,
        MONGODB_URI: "",
      }),
    /MONGODB_URI/,
  );
});

test("rejects invalid port and invitation expiry values", () => {
  assert.throws(
    () =>
      validateEnvironment({
        ...validProductionEnvironment,
        PORT: "70000",
      }),
    /PORT/,
  );
  assert.throws(
    () =>
      validateEnvironment({
        ...validProductionEnvironment,
        WORKSPACE_INVITATION_EXPIRY_DAYS: "0",
      }),
    /WORKSPACE_INVITATION_EXPIRY_DAYS/,
  );
});

test("retains the local development origin default outside production", () => {
  assert.doesNotThrow(() =>
    validateEnvironment({ NODE_ENV: "development", PORT: "5000" }),
  );
});
