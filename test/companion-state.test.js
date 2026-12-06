import assert from "node:assert/strict";
import test from "node:test";
import { createActor } from "xstate";
import { validateContext } from "../src/companion/core/context.ts";
import { getDefaultPreferences } from "../src/companion/core/preferences.ts";
import { petMachine } from "../src/companion/core/state.ts";

const pageContext = {
  version: 1,
  hostId: "test",
  pageId: "test",
  revision: 1,
  phase: "ready",
  facts: {},
  topicIds: [],
  actionIds: [],
  ai: "off",
};

function startPet() {
  return createActor(petMachine, {
    input: {
      pageContext,
      preferences: getDefaultPreferences(),
      layout: { zones: [], exclusions: [] },
    },
  }).start();
}

test("the companion reports suspended visibility while task events continue", () => {
  const pet = startPet();
  const send = (type) => pet.send({ type });
  send("APPEAR");
  send("DRAG_START");
  assert.equal(pet.getSnapshot().context.visibility, "visible");
  send("DRAG_END");
  for (const [pause, resume] of [
    ["OVERLAY_OPEN", "OVERLAY_CLOSE"],
    ["TEXT_ENTRY_START", "TEXT_ENTRY_END"],
    ["PRINT_START", "PRINT_END"],
    ["TAB_HIDDEN", "TAB_VISIBLE"],
    ["SUSPEND", "RESUME"],
  ]) {
    send(pause);
    assert.equal(pet.getSnapshot().value, "suspended", pause);
    assert.equal(pet.getSnapshot().context.visibility, "suspended", pause);
    send("TASK_COMPLETED");
    assert.equal(pet.getSnapshot().context.visibility, "suspended");
    send(resume);
    assert.equal(pet.getSnapshot().context.visibility, "visible", resume);
  }
  send("SUSPEND");
  send("HIDE");
  send("RESUME");
  assert.equal(pet.getSnapshot().context.visibility, "hidden");
  pet.stop();
});

test("a host can say a task is blocked and clear it when work resumes", () => {
  const pet = startPet();
  const blocked = validateContext({ ...pageContext, phase: "blocked" });
  assert.ok(blocked);
  pet.send({ type: "APPEAR" });
  pet.send({ type: "SET_CONTEXT", ctx: blocked });
  assert.equal(pet.getSnapshot().context.body, "concerned");
  assert.equal(pet.getSnapshot().context.visibility, "visible");
  pet.send({ type: "TIP_READY", tipId: "tip", content: "Wait for input first" });
  assert.equal(pet.getSnapshot().context.currentTipId, null);
  pet.send({ type: "SET_CONTEXT", ctx: pageContext });
  assert.equal(pet.getSnapshot().context.body, "idle");
  pet.stop();
});

test("the companion records which tip was shown and respects the cooldown", () => {
  const pet = startPet();
  pet.send({ type: "APPEAR" });
  pet.send({ type: "TIP_READY", tipId: "first", content: "First tip" });
  assert.equal(pet.getSnapshot().context.currentTipId, "first");
  assert.equal(pet.getSnapshot().context.tipCount, 1);
  pet.send({ type: "BUBBLE_DISMISS" });
  assert.equal(pet.getSnapshot().context.currentTipId, null);
  pet.send({ type: "TIP_READY", tipId: "second", content: "Second tip" });
  assert.equal(pet.getSnapshot().context.tipCount, 1);
  pet.stop();
});
