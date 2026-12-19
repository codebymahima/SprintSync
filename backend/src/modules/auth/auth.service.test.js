import assert from "node:assert/strict";
import test, { after } from "node:test";
import {
  createAccessToken,
  hashRefreshToken,
  verifyAccessToken,
} from "./auth.service.js";

const originalSecret = process.env.JWT_ACCESS_SECRET;
process.env.JWT_ACCESS_SECRET = "test-only-secret-with-at-least-32-bytes";

after(() => {
  if (originalSecret === undefined) {
    delete process.env.JWT_ACCESS_SECRET;
  } else {
    process.env.JWT_ACCESS_SECRET = originalSecret;
  }
});

test("access token binds the user to the refresh session", () => {
  const token = createAccessToken("user-id", "session-id");
  const payload = verifyAccessToken(token);

  assert.equal(payload.sub, "user-id");
  assert.equal(payload.sid, "session-id");
  assert.equal(payload.exp - payload.iat, 15 * 60);
});

test("tampered access tokens are rejected", () => {
  const token = createAccessToken("user-id", "session-id");

  assert.throws(() => verifyAccessToken(`${token}tampered`), {
    statusCode: 401,
  });
});

test("refresh-token persistence uses a one-way digest", () => {
  const token = "random-refresh-token";
  const digest = hashRefreshToken(token);

  assert.notEqual(digest, token);
  assert.equal(digest, hashRefreshToken(token));
  assert.match(digest, /^[a-f0-9]{64}$/);
});
