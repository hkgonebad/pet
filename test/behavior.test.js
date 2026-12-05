import assert from "node:assert/strict";
import { test } from "node:test";
import { bindPet, clampPosition, createPetState } from "../src/behavior.js";

test("real chat state wins over play; pause, motion and hidden stop reactions", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const pet = createPetState(["coat", "casual"]);
  pet.start();
  pet.hover("head");
  assert.equal(pet.getSnapshot().action, "shy");
  pet.setPhase("thinking");
  pet.act("dance");
  assert.equal(pet.getSnapshot().action, null);
  assert.equal(pet.getSnapshot().phase, "thinking");
  pet.setPhase("idle");
  pet.setPaused(true);
  pet.act("wave");
  assert.equal(pet.getSnapshot().action, null);
  pet.setAppearance("casual");
  assert.equal(pet.getSnapshot().appearance, "casual");
  pet.setPaused(false);
  pet.setReducedMotion(true);
  pet.act("dance");
  assert.equal(pet.getSnapshot().action, null);
  pet.setReducedMotion(false);
  pet.setHidden(true);
  pet.event("task.done");
  assert.equal(pet.getSnapshot().action, null);
  pet.setHidden(false);
  pet.event("task.done");
  assert.equal(pet.getSnapshot().mood, "happy");
  t.mock.timers.tick(2200);
  assert.equal(pet.getSnapshot().action, null);
  t.mock.timers.tick(45000);
  assert.equal(pet.getSnapshot().action, "rest");
  pet.stop();
  t.mock.timers.tick(100000);
  assert.equal(pet.getSnapshot().action, "rest");
  assert.throws(() => pet.setAppearance("unknown"));
  assert.throws(() => pet.setPhase("fake success"));
  assert.throws(() => pet.act("run command"));
  assert.throws(() => pet.place({ x: NaN, y: 10 }));
  assert.deepEqual(
    clampPosition({ x: -20, y: 900 }, { width: 160, height: 220 }, { width: 390, height: 844 }),
    { x: 8, y: 616 },
  );
});

test("dragging clamps to screen, suppresses click, and removes every listener", () => {
  class Target {
    events = new Map();
    addEventListener(name, fn) {
      this.events.set(name, fn);
    }
    removeEventListener(name) {
      this.events.delete(name);
    }
    getBoundingClientRect() {
      return { left: 10, top: 20, width: 140, height: 200 };
    }
    setPointerCapture() {
      this.captured = true;
    }
    hasPointerCapture() {
      return this.captured;
    }
    releasePointerCapture() {
      this.captured = false;
    }
    fire(name, event) {
      this.events.get(name)?.(event);
    }
  }
  const oldWindow = globalThis.window,
    oldDocument = globalThis.document;
  globalThis.window = new Target();
  window.innerHeight = 844;
  globalThis.document = { documentElement: { clientWidth: 390 } };
  const shell = new Target(),
    handle = new Target(),
    art = new Target();
  shell.ownerDocument = { ...document, defaultView: window };
  const pet = createPetState();
  pet.start();
  const cleanup = bindPet(shell, handle, art, pet);
  let prevented = false,
    stopped = false;
  const event = {
    button: 0,
    isPrimary: true,
    pointerId: 1,
    clientX: 40,
    clientY: 50,
    preventDefault() {
      prevented = true;
    },
    stopImmediatePropagation() {
      stopped = true;
    },
  };
  try {
    handle.fire("pointerdown", event);
    handle.fire("pointermove", { ...event, clientX: 1000, clientY: 1000 });
    assert.equal(pet.getSnapshot().dragging, true);
    assert.deepEqual(pet.getSnapshot().position, { x: 242, y: 636 });
    handle.fire("pointerup", event);
    handle.fire("click", event);
    assert.equal(prevented, true);
    assert.equal(stopped, true);
    assert.equal(pet.getSnapshot().dragging, false);
    cleanup();
    assert.equal(handle.events.size, 0);
    assert.equal(window.events.size, 0);
  } finally {
    pet.stop();
    globalThis.window = oldWindow;
    globalThis.document = oldDocument;
  }
});

test("custom JSON maps events, face regions, mood labels and reaction timing", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const pet = createPetState(["coat"], {
    actions: { nod: { mood: "agree", durationMs: 1000 } },
    events: { "ticket.created": "nod" },
    hover: { cheek: "nod" },
    regions: [{ name: "cheek", left: 0.3, top: 0.1, right: 0.7, bottom: 0.3 }],
    idleAfterMs: 0,
  });
  pet.start();
  pet.event("ticket.created");
  assert.equal(pet.getSnapshot().action, "nod");
  assert.equal(pet.getSnapshot().mood, "agree");
  t.mock.timers.tick(1000);
  assert.equal(pet.getSnapshot().action, null);
  pet.point(0.5, 0.2);
  assert.equal(pet.getSnapshot().action, "nod");
  pet.stop();
  assert.throws(() => createPetState(["coat"], { events: { bad: "unknown" } }));
  assert.throws(() => createPetState(["coat"], { apiKey: "no" }));
});

test("idle choices honor needs, weights, cooldowns, pause and manual-only mode", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  t.mock.method(Math, "random", () => 0);
  const pet = createPetState(["default"], {
    idleAfterMs: 1000,
    idleJitterMs: 200,
    actions: {
      train: { mood: "proud", durationMs: 100, energy: -60 },
      nap: { mood: "sleepy", durationMs: 100, energy: 60 },
    },
    idleActions: [
      { action: "train", weight: 5, cooldownMs: 4000, minEnergy: 40 },
      { action: "nap", weight: 1, maxEnergy: 30 },
    ],
  });
  pet.start();
  t.mock.timers.tick(1000);
  assert.equal(pet.getSnapshot().action, "train");
  assert.equal(pet.getSnapshot().energy, 15);
  t.mock.timers.tick(100);
  t.mock.timers.tick(1000);
  assert.equal(pet.getSnapshot().action, "nap");
  assert.equal(pet.getSnapshot().energy, 75);
  t.mock.timers.tick(100);
  assert.equal(pet.surprise(), false, "train is cooling down; nap is not needed");
  pet.setAuto(false);
  t.mock.timers.tick(10000);
  assert.equal(pet.getSnapshot().action, null);
  assert.equal(pet.surprise(), true, "explicit play works with random idle off");
  pet.setPaused(true);
  assert.equal(pet.surprise(), false);
  pet.stop();
  pet.setPaused(false);
  pet.start();
  assert.equal(pet.getSnapshot().action, null, "restart clears stale actions");
  pet.stop();
});

test("weighted idle moves avoid repeats and use the configured random delay", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  t.mock.method(Math, "random", () => 0.8);
  const pet = createPetState(["default"], {
    idleAfterMs: 1000,
    idleJitterMs: 500,
    idleActions: [
      { action: "wave", weight: 1 },
      { action: "look", weight: 9 },
    ],
  });
  pet.start();
  t.mock.timers.tick(1399);
  assert.equal(pet.getSnapshot().action, null);
  t.mock.timers.tick(1);
  assert.equal(pet.getSnapshot().action, "look");
  pet.surprise();
  assert.equal(pet.getSnapshot().action, "wave", "do not repeat when another move is ready");
  pet.stop();
});

test("repeat touch changes comfort, holds a face, then settles; busy and stopped pets do not react", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const pet = createPetState(["default"], {
    idleAfterMs: 0,
    repeatTapCount: 2,
    actions: { shy: { mood: "angry", durationMs: 100, holdMs: 3000, comfort: -40 } },
    events: { "world.throw": "shy", "world.land": "happy" },
  });
  pet.start();
  pet.tap();
  pet.tap();
  assert.equal(pet.getSnapshot().mood, "angry");
  assert.equal(pet.getSnapshot().comfort, 30);
  t.mock.timers.tick(100);
  assert.equal(pet.getSnapshot().action, null);
  assert.equal(pet.getSnapshot().settling, true);
  pet.hover("body");
  assert.equal(pet.getSnapshot().mood, "angry", "hover cannot erase the reaction");
  t.mock.timers.tick(3000);
  assert.equal(pet.getSnapshot().mood, "calm");
  assert.equal(pet.getSnapshot().comfort, 40);
  pet.event("world.throw");
  pet.event("world.land");
  assert.equal(pet.getSnapshot().mood, "angry", "landing does not erase a throw reaction");
  pet.setPhase("thinking");
  pet.tap();
  pet.tap();
  assert.equal(pet.getSnapshot().mood, "busy");
  t.mock.timers.tick(10000);
  assert.equal(pet.getSnapshot().mood, "busy", "old mood timer cannot override chat");
  pet.setPhase("idle");
  pet.settle();
  pet.tap();
  assert.equal(pet.getSnapshot().action, "happy");
  pet.stop();
  t.mock.timers.tick(10000);
  assert.equal(pet.getSnapshot().action, "happy");
});

test("behavior rejects invalid needs, timings and unknown idle moves", () => {
  for (const patch of [
    { idleActions: [{ action: "missing" }] },
    { idleActions: [{ action: "wave", weight: 0 }] },
    { idleActions: [{ action: "wave", minEnergy: 90, maxEnergy: 20 }] },
    { idleActions: [{ action: "wave", cooldownMs: -1 }] },
    { idleActions: [{ action: "wave", minComfort: Infinity }] },
    { idleActions: [{ action: "wave" }, { action: "wave" }] },
    { idleActions: Array(1) },
    { idleJitterMs: -1 },
    { actions: { wave: { mood: "happy", durationMs: 100, energy: NaN } } },
    { actions: { wave: { mood: "happy", durationMs: 100, holdMs: 60001 } } },
  ])
    assert.throws(() => createPetState(["default"], patch));
});
