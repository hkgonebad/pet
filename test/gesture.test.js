import assert from "node:assert/strict";
import test from "node:test";
import { clampPosition, createPetState } from "../src/behavior.js";
import { commandFromText, createGestures } from "../src/command.js";
import { rememberPet } from "../src/preferences.js";
import { bindWardrobe, hidingEdge } from "../src/wardrobe.js";
import { readPlaces } from "../src/world.js";

test("gesture requests must match the entire phrase and an available action", () => {
  const actions = [
    "roll",
    "wink",
    "wave",
    "happy",
    "heart",
    "cheer",
    "surprise",
    "dance",
    "shy",
    "look",
    "rest",
    "hop-away",
  ];
  const played = [];
  const pet = {
    getAvailableActions: () => actions,
    command: ({ action }) => played.push(action) > 0,
  };
  const g = createGestures(pet, { name: "Pip", aliases: { "hop-away": ["back up"] } });
  for (const [phrase, action] of Object.entries({
    "do a rollup": "roll",
    "roll up": "roll",
    "Pip, could you please do a barrel roll?": "roll",
    flip: "roll",
    "wave hello": "wave",
    "please wink": "wink",
    wave: "wave",
    "happy hop": "happy",
    "send a heart": "heart",
    cheer: "cheer",
    "surprise me": "surprise",
    dance: "dance",
    "shy smile": "shy",
    "look closer": "look",
    "take a break": "rest",
    "back up": "hop-away",
  }))
    assert.equal(g.match(phrase), action, phrase);
  for (const phrase of [
    "What is Rollup?",
    "give me a rollup of this article",
    "roll up sales",
    "wave theory",
    "look up prices",
    "again",
  ])
    assert.equal(g.match(phrase), undefined);
  assert.throws(() =>
    commandFromText("look up prices", { actions: { look: {} }, expressions: {} }),
  );
  assert.throws(() => createGestures(pet, { aliases: { missing: ["hi"] } }));
  assert(!g.replay());
  assert(g.play("roll"));
  assert(!g.play("nope"));
  assert.equal(g.match("one more time"), "roll");
  assert(g.replay());
  assert.deepEqual(played, ["roll", "roll"]);
  g.clear();
  assert.equal(g.match("again"), undefined);
});
test("declared bounds choose the nearest usable edge, then the viewport", () => {
  const box = { x: 200, y: 200, width: 60, height: 60 },
    view = { width: 500, height: 500 };
  for (const [edge, kind, x, y] of [
    ["top", "footer", 190, 100],
    ["bottom", "form", 190, 280],
    ["left", "sidebar", 100, 190],
    ["right", "image", 280, 190],
  ]) {
    const places = readPlaces([{ id: "p", kind, rect: { x, y, width: 80, height: 80 } }]);
    assert.equal(hidingEdge(box, places, view).edge, edge);
  }
  assert.equal(hidingEdge(box, [], view).id, null);
  assert.equal(hidingEdge(box, [], { ...view, insets: { left: 25 } }).x, -175);
  assert.equal(hidingEdge({ ...box, x: 360 }, [], { ...view, insets: { right: 20 } }).x, 60);
  assert.deepEqual(
    clampPosition({ x: 600, y: 2 }, box, { ...view, insets: { top: 52, right: 20 } }),
    { x: 412, y: 60 },
  );
  assert.throws(() => clampPosition(box, box, { ...view, insets: { top: NaN } }), /insets/);
});
test("every change masks the leading edge, swaps under cover and keeps position", async () => {
  const box = { x: 200, y: 200, width: 60, height: 60 },
    view = { width: 500, height: 500 };
  for (const [x, y, mask] of [
    [190, 100, "inset(100% 0 0 0)"],
    [190, 280, "inset(0 0 100% 0)"],
    [100, 190, "inset(0 0 0 100%)"],
    [280, 190, "inset(0 100% 0 0)"],
  ]) {
    const p = createPetState(["default", "other"]);
    p.place({ x: 200, y: 200 });
    const steps = [];
    const art = {
      ownerDocument: { defaultView: new EventTarget() },
      parentElement: new EventTarget(),
      getBoundingClientRect: () => box,
      animate(frames) {
        steps.push({ frames, appearance: p.getState().appearance });
        return { finished: Promise.resolve(), cancel() {} };
      },
    };
    const world = {
      stop() {},
      getEnvironment: () => [{ id: "card", kind: "card", rect: { x, y, width: 80, height: 80 } }],
      reactAt() {},
    };
    const wardrobe = bindWardrobe(p, art, world, () => view, {
      other: { move: "swish", peek: "missing" },
    });
    assert(await wardrobe.change(["default", "other"], "other"));
    assert.equal(steps[2].frames.at(-1).clipPath, mask);
    assert.equal(steps[2].appearance, "default");
    assert.equal(steps[3].appearance, "other");
    assert(steps[3].frames.every((f) => f.opacity === 0 && f.clipPath === mask));
    assert.equal(steps[4].frames[1].clipPath, mask.replace("100%", "55%"));
    assert.deepEqual(p.getState().position, { x: 200, y: 200 });
    assert.equal(p.getState().side, "right");
    wardrobe.destroy();
  }
});
test("blocked storage does not block a pet", () => {
  const p = createPetState();
  const off = rememberPet(p, "local");
  p.setHidden(true);
  p.place({ x: 10, y: 30 });
  assert(p.getState().hidden);
  off();
});
