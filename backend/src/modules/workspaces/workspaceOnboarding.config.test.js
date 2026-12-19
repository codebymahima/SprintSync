import assert from "node:assert/strict";
import test from "node:test";
import { getInvitationExpiryMs } from "./workspaceOnboarding.config.js";

test("invitation expiry is configured at runtime with a seven-day default", () => {
  const original = process.env.WORKSPACE_INVITATION_EXPIRY_DAYS;
  try {
    delete process.env.WORKSPACE_INVITATION_EXPIRY_DAYS;
    assert.equal(getInvitationExpiryMs(), 7 * 24 * 60 * 60 * 1000);
    process.env.WORKSPACE_INVITATION_EXPIRY_DAYS = "12";
    assert.equal(getInvitationExpiryMs(), 12 * 24 * 60 * 60 * 1000);
    process.env.WORKSPACE_INVITATION_EXPIRY_DAYS = "0";
    assert.throws(getInvitationExpiryMs, /must be a positive whole number/);
  } finally {
    if (original === undefined) {
      delete process.env.WORKSPACE_INVITATION_EXPIRY_DAYS;
    } else {
      process.env.WORKSPACE_INVITATION_EXPIRY_DAYS = original;
    }
  }
});
