import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import mongoose from "mongoose";
import Workspace from "./workspace.model.js";
import WorkspaceMembership from "./workspaceMembership.model.js";
import { manageWorkspaceJoinCode } from "./workspaceOnboarding.service.js";

const hash = (value) =>
  createHash("sha256").update(value, "utf8").digest("hex");

test("join-code management selects workspace status for every action", async (t) => {
  const workspaceId = new mongoose.Types.ObjectId();
  const actorId = new mongoose.Types.ObjectId();
  const session = {
    withTransaction: async (operation) => operation(),
    endSession: async () => {},
  };
  let document;
  const selections = [];

  t.mock.method(mongoose, "startSession", async () => session);
  t.mock.method(Workspace, "findById", () => {
    let selection = "";
    return {
      select(value) {
        selection = value;
        selections.push(value);
        return this;
      },
      session: async () => {
        if (!selection.split(/\s+/).includes("status")) {
          return {
            ...document.toObject(),
            status: undefined,
            save: async () => {},
          };
        }
        return document;
      },
    };
  });
  t.mock.method(Workspace, "updateOne", async () => ({}));
  t.mock.method(WorkspaceMembership, "findOne", () => ({
    select() {
      return this;
    },
    session: async () => ({ workspaceRole: "OWNER" }),
  }));
  t.mock.method(Workspace.prototype, "save", async () => {});

  const actionCases = [
    { action: "ENABLE", enabledBefore: false, codeBefore: null, enabledAfter: true },
    {
      action: "DISABLE",
      enabledBefore: true,
      codeBefore: hash("EXISTINGJOICODE1234"),
      enabledAfter: false,
    },
    { action: "REGENERATE", enabledBefore: false, codeBefore: null, enabledAfter: true },
  ];

  for (const { action, enabledBefore, codeBefore, enabledAfter } of actionCases) {
    document = Workspace.hydrate({
      _id: workspaceId,
      status: "ACTIVE",
      joinCodeEnabled: enabledBefore,
      joinCodeHash: codeBefore,
    });

    const result = await manageWorkspaceJoinCode(
      workspaceId,
      actorId,
      action,
    );

    assert.equal(result.joinCodeEnabled, enabledAfter, action);
    assert.ok(selections.at(-1).split(/\s+/).includes("status"), action);
    if (action === "DISABLE") {
      assert.equal(result.joinCode, undefined);
    } else {
      assert.match(result.joinCode, /^[A-F0-9]{32}$/);
    }
  }
});
