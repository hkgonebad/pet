import assert from "node:assert/strict";
import test from "node:test";
import { attentionPose, blinkParts, partZone } from "../src/attention.js";
import { createPetState } from "../src/behavior.js";
import { removeJoint } from "../src/editor.js";
import { makeSkin } from "../src/presets.js";
import { readSkin } from "../src/skin.js";

test("the clip duration wins over a built-in action timer", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const pet = createPetState();
  t.after(() => pet.stop());
  pet.start();
  pet.playClip("wave", 5000);
  t.mock.timers.tick(4999);
  assert.equal(pet.getSnapshot().action, "wave");
  t.mock.timers.tick(1);
  assert.equal(pet.getSnapshot().action, null);
});

test("the shared action controller interrupts loops, replays a move and blocks unavailable moves", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const pet = createPetState(["coat"], { idleAfterMs: 0 });
  t.after(() => pet.stop());
  pet.setClips({ spin: { duration: 900, repeat: true }, wave: { duration: 700, repeat: false } });
  pet.start();
  assert.equal(pet.playClip("spin", 900, true), true);
  t.mock.timers.tick(5000);
  assert.equal(pet.getSnapshot().action, "spin");
  assert.equal(pet.act("wave"), true);
  const first = pet.getSnapshot();
  assert.equal(first.action, "wave");
  t.mock.timers.tick(1000);
  assert.equal(pet.act("wave"), true);
  assert.equal(pet.getSnapshot().actionVersion, first.actionVersion + 1);
  assert.equal(pet.act("dance"), false);
  t.mock.timers.tick(2200);
  assert.equal(pet.getSnapshot().action, null);
  pet.setPaused(true);
  assert.equal(pet.playClip("spin", 900, true), false);
});

test("body roles work with custom names and survive deleting a joint subtree", () => {
  const skin = makeSkin();
  skin.bodyRoles = { head: "left-thigh", feet: ["right-foot"], eyes: ["left-eye"] };
  const read = readSkin(skin);
  assert.equal(
    partZone(
      read,
      read.parts.find((p) => p.bone === "left-foot"),
    ),
    "head",
  );
  assert.deepEqual(blinkParts(read), ["left-eye"]);
  assert.notEqual(attentionPose(read, { x: 20, near: 1 }).bones["left-thigh"].rotate, 0);
  const reduced = removeJoint(read, "left-thigh");
  assert.equal(reduced.bodyRoles.head, undefined);
  assert.deepEqual(reduced.bodyRoles.feet, ["right-foot"]);
  assert.throws(() => readSkin({ ...read, bodyRoles: { eyes: ["missing"] } }), /known/);
});
