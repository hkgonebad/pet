import assert from "node:assert/strict";
import test from "node:test";
import { createPetState } from "../src/behavior.js";
import { createPetWorld, readPlaces, readWorldRules, stepThrow } from "../src/world.js";

test("throw steps stay inside the viewport, land on cards and stop at form bounds", () => {
  const rules = readWorldRules({ bounce: 0 });
  assert.throws(() => readWorldRules({ gravity: Infinity }));
  assert.throws(() =>
    readPlaces([{ id: "card", kind: "card", rect: { x: 0, y: 0, width: -1, height: 3 } }]),
  );
  const places = readPlaces([
    { id: "card", kind: "card", rect: { x: 100, y: 250, width: 300, height: 80 } },
  ]);
  let body = { x: 120, y: 0, width: 40, height: 40 },
    velocity = { x: 0, y: 2000 },
    landed;
  for (let i = 0; i < 120; i++) {
    const next = stepThrow(body, velocity, 1 / 60, { width: 600, height: 600 }, rules, places);
    body = { ...body, ...next.position };
    velocity = next.velocity;
    landed = next.landed || landed;
  }
  assert.equal(landed, "card");
  assert.equal(body.y, 210);
  const wall = stepThrow(
    { x: 558, y: 10, width: 40, height: 40 },
    { x: 5000, y: 0 },
    0.05,
    { width: 600, height: 600 },
    rules,
  );
  assert.ok(wall.position.x <= 560);
  const form = stepThrow(
    { x: 0, y: 100, width: 40, height: 40 },
    { x: 2000, y: 0 },
    0.05,
    { width: 600, height: 600 },
    rules,
    readPlaces([{ id: "form", kind: "form", rect: { x: 60, y: 80, width: 200, height: 100 } }]),
  );
  assert.ok(form.position.x + 40 <= 60);
  assert.equal(form.landed, "form");
});

test("throws bounce and land inside the same safe area as dragging", () => {
  const view = {
    width: 400,
    height: 600,
    insets: { top: 52, left: 12, right: 30, bottom: 20 },
    margin: 8,
  };
  const rules = readWorldRules({ gravity: 0, bounce: 0 });
  const body = { x: 24, y: 64, width: 60, height: 80 };
  const up = stepThrow(body, { x: -1000, y: -1000 }, 0.02, view, rules);
  assert.deepEqual(up.position, { x: 20, y: 60 });
  const down = stepThrow({ ...body, x: 300, y: 488 }, { x: 1000, y: 1000 }, 0.02, view, rules);
  assert.deepEqual(down.position, { x: 302, y: 492 });
  assert.equal(down.landed, "viewport");
  const pet = createPetState();
  const world = createPetWorld(pet, { getBody: () => body, getViewport: () => view });
  world.setPlaces([{ id: "high", kind: "card", rect: { x: 20, y: 115, width: 90, height: 20 } }]);
  world.settle();
  assert.equal(pet.getState().position, null);
  world.destroy();
});

test("world settles only near declared cards and honors pause and typing", () => {
  const pet = createPetState(),
    seen = [];
  let box = { x: 100, y: 169, width: 40, height: 40 };
  pet.subscribe(() => {
    if (pet.getSnapshot().position) box = { ...box, ...pet.getSnapshot().position };
  });
  const world = createPetWorld(pet, {
    getBody: () => box,
    getViewport: () => ({ width: 600, height: 600 }),
    onChange: (e) => seen.push(e),
  });
  world.setPlaces([{ id: "card", kind: "card", rect: { x: 80, y: 220, width: 200, height: 100 } }]);
  world.settle();
  assert.equal(box.y, 180);
  assert.equal(seen.at(-1).place, "card");
  pet.place({ x: 100, y: 160 });
  pet.setPaused(true);
  world.settle();
  assert.equal(box.y, 160);
  pet.setPaused(false);
  world.setBusy(true);
  world.settle();
  assert.equal(box.y, 160);
  world.setBusy(true, "dialog");
  world.setBusy(false);
  world.settle();
  assert.equal(box.y, 160);
  world.setBusy(false, "dialog");
  world.settle();
  assert.equal(box.y, 180);
  world.destroy();
  pet.stop();
});
