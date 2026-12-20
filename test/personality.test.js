import assert from "node:assert/strict";
import test from "node:test";
import {
  createPetState,
  makeStarter,
  readSkin,
  sampleAction,
  spriteSkin,
  starters,
} from "../src/index.js";
import { readBehavior } from "../src/settings.js";
import { resolveSkinBehavior } from "../src/skin.js";

test("every starter has working joints, a signature move and matching reactions", () => {
  assert.equal(new Set(starters.map((p) => p.id)).size, 56);
  const skeletons = new Set();
  const roles = new Set();
  for (const { id } of starters) {
    const skin = makeStarter(id);
    assert.equal(skin.id, id);
    assert.deepEqual(readSkin(skin), skin);
    skeletons.add(skin.bones.map((b) => b.id).join(","));
    roles.add(JSON.stringify(skin.behavior.personality));
    const trick = skin.nature.signature;
    assert.notDeepEqual(sampleAction(skin, trick, 0), sampleAction(skin, trick, 0.5), id);
    assert.equal(skin.behavior.events["task.done"], trick);
    for (const action of Object.keys(skin.actions))
      for (const t of [0, 0.5, 1]) {
        const pose = sampleAction(skin, action, t);
        for (const joint of skin.bones) {
          const { rotate } = pose.bones[joint.id];
          assert(rotate >= joint.min && rotate <= joint.max, id);
        }
      }
  }
  assert.equal(skeletons.size, 8);
  assert.equal(roles.size, starters.length);
});

test("signature effects follow the drawing and reset after playback", () => {
  const sample = (id, t) => {
    const skin = makeStarter(id);
    return sampleAction(skin, skin.nature.signature, t);
  };
  assert.equal(sample("robot", 0).parts.cab.opacity, 0);
  const truck = sample("robot", 0.5);
  assert.equal(truck.parts.cab.opacity, 1);
  assert(truck.bones["leg-left"].x < -15 && truck.bones["leg-right"].x > 15);
  assert.equal(sample("robot", 1).parts.cab.opacity, 0);
  assert.equal(sample("drone", 0.32).parts["left-bolt"].opacity, 1);
  assert.equal(sample("drone", 0.32).parts["right-bolt"].opacity, 0);
  assert.equal(sample("drone", 0.5).parts["right-bolt"].opacity, 1);
  const wizard = makeStarter("moon-wizard");
  assert.equal(wizard.parts.find((p) => p.id === "orb").bone, "right-hand");
  assert.equal(sample("moon-wizard", 0.5).parts.orb.opacity, 1);
  assert.equal(sample("moon-wizard", 1).parts.orb.opacity, 0);
  assert(Object.values(sample("moss-ninja", 0.5).parts).every((p) => p.opacity === 0));
  assert.match(makeStarter("cheshire-cat").actions["last-grin"].line, /screen/);
});

test("host settings override individual traits and preserve skin moves", (t) => {
  const skin = makeStarter("moss-wizard");
  const rules = resolveSkinBehavior(skin, {
    idleMood: "quiet",
    personality: { confidence: 0 },
    actions: { wave: { durationMs: 700, mood: "bold" } },
  });
  const pet = createPetState(["default"], rules);
  t.after(() => pet.stop());
  pet.setClips(skin.actions);
  pet.start();
  assert.equal(pet.getState().mood, "quiet");
  assert.equal(pet.getPersonality().confidence, 0);
  assert.equal(pet.getPersonality().curiosity, 90);
  pet.getPersonality().confidence = 42;
  assert.equal(pet.getPersonality().confidence, 0);
  pet.event("task.done");
  assert.equal(pet.getState().action, "cast");
  assert.equal(pet.getState().feelings.energy, pet.getState().energy);
  assert.equal(pet.getInteractionMemory().length, 0);
  assert(Object.isFrozen(pet.getState().feelings));
  assert.throws(() => resolveSkinBehavior(skin, { actions: null }));
  for (const personality of [
    { unknown: 10 },
    { ego: 101 },
    { ego: -1 },
    { patience: 0.5 },
    { confidence: "10" },
  ])
    assert.throws(() => readBehavior({ personality }));
  for (const memory of [{ forgetAfterMinutes: 0 }, { rememberInteractions: "true" }, { extra: 42 }])
    assert.throws(() => readBehavior({ memory }));
});

test("feelings react to traits and memory expires, stays bounded and resets", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000 });
  const memory = { rememberInteractions: true, forgetAfterMinutes: 1 };
  const pet = createPetState(["default"], {
    idleAfterMs: 0,
    memory,
    personality: { friendliness: 100, patience: 0, sensitivity: 100 },
  });
  t.after(() => pet.stop());
  pet.start();
  pet.tap();
  assert.equal(pet.getState().feelings.trust, 60);
  pet.tap();
  pet.tap();
  const first = pet.getState().feelings.annoyance;
  assert(first > 0);
  for (let i = 0; i < 80; i++) pet.tap();
  assert.equal(pet.getInteractionMemory().length, 64);
  assert.equal(pet.getInteractionMemory()[0], "repeat-tap");
  for (const value of Object.values(pet.getState().feelings)) assert(value >= 0 && value <= 100);
  t.mock.timers.tick(60001);
  assert.deepEqual(pet.getInteractionMemory(), []);
  pet.setBehavior({ memory, personality: { patience: 100, sensitivity: 0 } });
  pet.tap();
  pet.tap();
  pet.tap();
  assert(pet.getState().feelings.annoyance < first);
  pet.settle();
  assert.deepEqual(pet.getInteractionMemory(), []);
  assert.equal(pet.getState().feelings.annoyance, 0);
});

test("trust makes a playful choice more likely after a friendly tap", (t) => {
  t.mock.method(Math, "random", () => 0.52);
  for (const friendliness of [0, 100]) {
    const pet = createPetState(["default"], {
      idleAfterMs: 0,
      idleActions: [{ action: "dance" }, { action: "rest" }],
      tapAction: "wave",
      personality: { friendliness, curiosity: 50, playfulness: 50 },
    });
    t.after(() => pet.stop());
    pet.start();
    pet.tap();
    pet.surprise();
    assert.equal(pet.getState().action, friendliness ? "dance" : "rest");
  }
});

test("idle-only sprite accepts personality but rejects explicit missing moves", () => {
  const sprite = spriteSkin({ href: "/sprite.png", columns: 2 });
  const skin = readSkin({ ...sprite, behavior: { personality: { ego: 75 } } });
  assert.deepEqual(readSkin(skin), skin);
  assert.equal(skin.behavior.tapAction, "idle");
  assert.throws(() => readSkin({ ...sprite, behavior: { tapAction: "dance" } }));
});

test("feeling rules work with events, taps and quiet updates without changing moves", (t) => {
  const rules = {
    "task.error": { energy: -8, trust: 3, annoyance: 7 },
    "task.done": { comfort: 100, annoyance: -50, boredom: 5 },
    tap: { trust: 0 },
    "repeat-tap": { comfort: -15, annoyance: 0 },
  };
  const pet = createPetState(["default"], {
    feelingChanges: rules,
    events: { "task.error": "look", "task.done": "look" },
    actions: { look: { mood: "curious", durationMs: 500, energy: 2, comfort: 4 } },
    memory: { rememberInteractions: true },
    repeatTapCount: 2,
  });
  t.after(() => pet.stop());
  rules["task.error"].energy = 98;
  assert.equal(pet.feel("task.done"), false);
  pet.start();
  assert(pet.event("task.error"));
  const state = pet.getState();
  assert.deepEqual(state.feelings, {
    comfort: 74,
    energy: 67,
    trust: 53,
    annoyance: 7,
    boredom: 0,
  });
  assert(pet.feel("task.done"));
  assert.equal(pet.getState().actionVersion, state.actionVersion);
  assert.equal(pet.getState().action, state.action);
  assert.equal(pet.getState().energy, 67);
  assert.equal(pet.getState().comfort, 100);
  assert.equal(pet.getState().feelings.annoyance, 0);
  assert.equal(pet.getState().feelings.boredom, 5);
  assert.deepEqual(pet.getInteractionMemory(), ["task.error", "task.done"]);
  pet.tap();
  assert.equal(pet.getState().feelings.trust, 53);
  pet.tap();
  assert.equal(pet.getState().comfort, 85);
  assert.equal(pet.getState().feelings.annoyance, 0);
  pet.setPaused(true);
  assert.equal(pet.feel("task.error"), false);
  pet.setPaused(false);
  pet.setReducedMotion(true);
  assert.equal(pet.event("task.error"), false);
  assert(pet.feel("task.error"));
  assert.equal(pet.getState().action, null);
  assert.equal(pet.getState().energy, 59);
  for (const name of ["constructor", "unknown", ["task.done"]]) assert.equal(pet.feel(name), false);
});

test("feeling changes validate and let a host override a single event", () => {
  for (const feelingChanges of [
    null,
    [],
    { tap: {} },
    { tap: null },
    { tap: { mood: 9 } },
    { tap: { trust: 0.2 } },
    { tap: { energy: -101 } },
    { tap: { trust: 101 } },
    { tap: { energy: "5" } },
    { constructor: { comfort: 0 } },
    JSON.parse('{"__proto__":{"comfort":3}}'),
    Object.fromEntries(Array.from({ length: 129 }, (_, i) => ["x" + i, { comfort: 1 }])),
  ])
    assert.throws(() => readBehavior({ feelingChanges }), TypeError);
  const skin = makeStarter("robot");
  skin.behavior.feelingChanges = { tap: { energy: 4 }, "task.done": { trust: 4 } };
  const rules = resolveSkinBehavior(readSkin(skin), { feelingChanges: { tap: { energy: -7 } } });
  assert.deepEqual(rules.feelingChanges, { tap: { energy: -7 }, "task.done": { trust: 4 } });
});
