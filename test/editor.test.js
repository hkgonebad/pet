import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { readPack } from "../demo/pack.js";
import { createPetState } from "../src/behavior.js";
import { draftSkin } from "../src/edit-server.js";
import {
  addEffect,
  addJoint,
  blankSkin,
  countFields,
  imageSkin,
  polygonPath,
  removeJoint,
  saveMove,
  setSignature,
  spriteSkin,
} from "../src/editor.js";
import { readPose, readSkin, sampleAction } from "../src/skin.js";
import { hasGallery } from "../tools/site-files.mjs";

test("sprite moves use local cell numbers on separate sheets and keep their timing", () => {
  const base = { href: "/poses.webp", columns: 4, rows: 2, width: 192, height: 256 };
  const skin = spriteSkin({
    ...base,
    extraSheets: [{ href: "/walk.webp", columns: 2, rows: 1 }],
    moves: {
      idle: 6,
      wave: [6, 7, 6],
      talking: [2, 3],
      walk: { sheet: 1, frames: [1, 0], duration: 450 },
    },
  });
  const sample = (action, time) => sampleAction(skin, action, time).parts;
  assert.equal(sample("idle", 0).picture.frame, 6);
  assert.equal(sample("wave", 0.4).picture.frame, 7);
  assert.equal(sample("talking", 1).picture.frame, 2);
  assert.equal(sample("walk", 0.4).picture.opacity, 0);
  assert.equal(sample("walk", 0.4)["picture-1"].frame, 1);
  assert.equal(sample("walk", 1)["picture-1"].frame, 0);
  assert.equal(sample("walk", 1)["picture-1"].opacity, 1);
  assert.equal(skin.behavior.actions.walk.durationMs, 450);
  assert.equal(skin.actions.talking.repeat, true);
  assert.equal(skin.actions.walk.repeat, false);
  for (const bad of [8, -1, [0.5], [], { sheet: 1, frames: [0] }, { frames: [1], typo: true }])
    assert.throws(() => spriteSkin({ ...base, moves: { wave: bad } }));
  assert.throws(() => spriteSkin({ ...base, frames: [0], moves: { idle: 0 } }));
});

test("effects follow a joint for one move and can be removed cleanly", () => {
  const skin = blankSkin();
  const attach = (value) => addEffect(value, "left-hand", "wave", 1, "bolt");
  const edited = attach(skin);
  assert.equal(edited.bones.at(-1).parent, "left-hand");
  assert.equal(attach(edited).parts.at(-1).id, "bolt-2");
  assert.equal(sampleAction(edited, "wave", 0.5).parts.bolt.opacity, 1);
  assert.equal(sampleAction(edited, "idle", 0.5).parts.bolt.opacity, 0);
  assert.deepEqual(removeJoint(edited, "bolt"), skin);
  for (const args of [
    ["missing", "wave", 1, "bolt"],
    ["root", "wave", 99, "spark"],
    ["head", "missing", 0, "spark"],
    ["root", "wave", 0, "toString"],
  ])
    assert.throws(() => addEffect(skin, ...args));
});
test("polygon outlines mirror every point without changing the source", () => {
  const points = Object.freeze(
    [
      [-10, 0],
      [10, 0],
      [18, 20],
      [18, 28],
      [-12, 28],
    ].map(Object.freeze),
  );
  assert.equal(polygonPath(points), "M-10 0 L10 0 L18 20 L18 28 L-12 28 Z");
  assert.equal(polygonPath(points, true), "M10 0 L-10 0 L-18 20 L-18 28 L12 28 Z");
  for (const invalid of [
    [],
    Array(3),
    [
      [0, 0],
      [1, 1],
      [NaN, 2],
    ],
    [
      [0, 0],
      [1, 1],
      [5000, 2],
    ],
    [[0, 0], [1, 1], Array(2)],
  ])
    assert.throws(() => polygonPath(invalid), TypeError);
  assert.throws(() => polygonPath(points, "left"), TypeError);
});

test("body edits keep references valid and sprite cells never blend", () => {
  const original = blankSkin(),
    removed = removeJoint(original, "right-arm");
  assert.ok(original.bones.length > removed.bones.length);
  assert.ok(
    !removed.bones.some((b) =>
      ["right-arm", "right-forearm", "right-hand", "right-index-tip"].includes(b.id),
    ),
  );
  assert.ok(removed.bones.some((b) => b.id === "right-foot"));
  const added = addJoint(removed, removed.bones[0].id, "tail");
  added.bones.at(-1).scaleY = 2;
  assert.equal(readSkin(added).bones.at(-1).scaleY, 2);
  assert.equal(sampleAction(added, "idle", 0.5).bones.tail.scaleY, 1);
  assert.throws(() => removeJoint(original, "missing"));
  const sprite = spriteSkin({ href: "/test.png", columns: 4, rows: 1 });
  readPose(sprite, sampleAction(sprite, "idle", 0.25));
  for (const [time, frame] of [
    [0, 0],
    [0.24, 0],
    [0.25, 1],
    [0.74, 2],
    [1, 0],
  ])
    assert.equal(sampleAction(sprite, "idle", time).parts.picture.frame, frame);
  assert.throws(() => readPose(sprite, { parts: { picture: { frame: 4 } } }));
  assert.throws(() => readPose(sprite, { parts: { picture: { columns: 2 } } }));
  assert.throws(() => spriteSkin({ href: "javascript:alert(1)", columns: 4, rows: 1 }));
  const cutout = imageSkin(
    "Cutout",
    128,
    128,
    [
      {
        id: "head-art",
        bone: "head",
        shape: "image",
        attrs: { href: "/head.png", width: 50, height: 50 },
      },
    ],
    [
      { id: "root", parent: null, x: 0, y: 0, min: -30, max: 30, travel: 10 },
      { id: "head", parent: "root", x: 50, y: 30, min: -45, max: 45 },
    ],
  );
  assert.equal(cutout.parts[0].bone, "head");
});

test("all gallery profiles have editable values and different default reactions", async () => {
  const zip = await readFile(new URL("../packs/pet-moves-102.zip", import.meta.url));
  checkProfiles(await readPack(new Blob([zip])));
  if (hasGallery) {
    const { characters, makeCharacter } = await import("../demo/characters.js");
    const { setNature } = await import("../demo/nature.js");
    const sprite = spriteSkin({ href: "/test.png", columns: 4, rows: 1 });
    assert.equal(sampleAction(setNature(sprite, "proud"), "idle", 0.25).parts.picture.frame, 1);
    checkProfiles(characters.map(({ id }) => makeCharacter(id)));
  }
});

function checkProfiles(characters) {
  const traits = new Set();
  for (const built of characters) {
    assert.ok(countFields(built) >= 300, built.id);
    assert.ok(built.bodyRoles.head);
    assert.ok(built.bodyRoles.root);
    assert.ok(
      built.bodyRoles.eyes.every(
        (id) => built.parts.find((part) => part.id === id).attrs.opacity !== 0,
      ),
    );
    traits.add(JSON.stringify(built.behavior.personality));
  }
  assert.equal(traits.size, characters.length);
  const vader = characters.find((skin) => skin.id === "ref-vader"),
    yoda = characters.find((skin) => skin.id === "ref-yoda"),
    vegeta = characters.find((skin) => skin.id === "ref-vegeta");
  assert.equal(vader.nature.mood, "angry");
  assert.equal(vegeta.nature.mood, "proud");
  assert.notDeepEqual(vader.actions.idle, yoda.actions.idle);
  const pet = createPetState();
  pet.setBehavior(vader.behavior);
  assert.equal(pet.getSnapshot().mood, "angry");
  pet.setPaused(true);
  pet.setBehavior(yoda.behavior);
  assert.equal(pet.getSnapshot().paused, true);
  assert.equal(pet.getSnapshot().mood, yoda.nature.mood);
  assert.throws(() => pet.setBehavior({ idleMood: "" }));
  assert.equal(pet.getSnapshot().mood, yoda.nature.mood);
  pet.stop();
}

test("AI draft uses the selected protocol, preserves image bytes and rejects invalid output", async () => {
  const skin = spriteSkin({ href: "data:image/png;base64,YWJj", columns: 2, rows: 1 });
  let payload;
  const options = {
    fetch: async (_url, init) => {
      payload = JSON.parse(init.body);
      const input = JSON.parse(payload.messages[1].content);
      assert.ok(!init.body.includes("YWJj"));
      input.skin.name = "Edited";
      const delta = JSON.stringify({
        choices: [{ delta: { content: JSON.stringify(input.skin) } }],
      });
      return new Response(`data: ${delta}\n\ndata: [DONE]\n\n`, {
        headers: { "content-type": "text/event-stream" },
      });
    },
  };
  const config = {
    protocol: "chat-completions",
    endpoint: "http://localhost:9000/test",
    model: "fixture",
  };
  const draft = await draftSkin(config, { skin, request: "Rename this pet" }, options);
  assert.equal(draft.name, "Edited");
  assert.equal(draft.parts[0].attrs.href, skin.parts[0].attrs.href);
  assert.equal(skin.name, "My sprite");
  await assert.rejects(draftSkin(config, { skin, request: "" }, options));
  await assert.rejects(
    draftSkin(
      config,
      { skin, request: "edit" },
      {
        fetch: async () =>
          new Response('data: {"choices":[{"delta":{"content":"bad JSON"}}]}\n\ndata: [DONE]\n\n', {
            headers: { "content-type": "text/event-stream" },
          }),
      },
    ),
  );
});

test("custom moves keep their rules through export, playback and signature changes", (t) => {
  const skin = blankSkin();
  const before = JSON.stringify(skin);
  const original = skin.nature.signature;
  const clip = { ...skin.actions[original], duration: 900 };
  const copy = saveMove(skin, "check-in", clip);
  assert.equal(copy.nature.signature, original);
  assert.deepEqual(copy.behavior.events, skin.behavior.events);
  const changed = saveMove(copy, original, clip, { replace: true });
  assert.deepEqual(changed.behavior.actions[original], {
    ...skin.behavior.actions[original],
    durationMs: 900,
  });
  const next = setSignature(changed, "check-in");
  assert.equal(next.behavior.events["task.done"], "check-in");
  assert.equal(next.behavior.events["task.error"], skin.behavior.events["task.error"]);
  assert.ok(next.behavior.idleActions.some((x) => x.action === "check-in"));
  assert.equal(
    setSignature(next, "look").behavior.idleActions.filter((x) => x.action === "look").length,
    1,
  );
  const saved = readSkin(JSON.parse(JSON.stringify(next)));
  const pet = createPetState(["default"], saved.behavior);
  t.after(() => pet.stop());
  pet.setClips(saved.actions);
  pet.start();
  assert(pet.event("task.done"));
  assert.equal(pet.getState().action, "check-in");
  assert.equal(pet.getState().actionDuration, 900);
  for (const bad of ["constructor", "__proto__", "", original, "bad name"])
    assert.throws(() => saveMove(skin, bad, clip));
  assert.throws(() => saveMove(skin, original, clip, { replace: "true" }));
  assert.throws(() => saveMove(skin, "bad", { ...clip, frames: [{ at: 0, pose: {} }] }));
  assert.throws(() => setSignature(skin, "missing"));
  assert.equal(JSON.stringify(skin), before);
});

test("image and sprite clips handle a burst of app events and respect interruptions", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1000 });
  const body = imageSkin("Pet photo", 128, 128, [
    {
      id: "photo",
      bone: "body",
      shape: "image",
      attrs: { href: "/pet.webp", width: 128, height: 128, x: 0, y: 0 },
    },
  ]);
  const grid = spriteSkin({ href: "/walk.png", columns: 6 });
  const clip = {
    duration: 750,
    repeat: false,
    frames: [
      { at: 0, pose: {} },
      { at: 0.5, pose: { bones: { body: { rotate: 12, y: -7 } } } },
      { at: 1, pose: {} },
    ],
  };
  for (const base of [body, grid]) {
    const skin = saveMove(base, "nod", clip, { signature: true });
    assert.equal(sampleAction(skin, "nod", 0.25).bones.body.rotate, 6);
    assert.deepEqual(readSkin(JSON.parse(JSON.stringify(skin))), skin);
    const pet = createPetState(["default"], {
      ...skin.behavior,
      idleAfterMs: 0,
      events: { "report.ready": "nod" },
    });
    pet.setClips(skin.actions);
    pet.start();
    assert.equal(pet.event(["report.ready"]), false);
    assert.equal(pet.event("constructor"), false);
    for (let i = 0; i < 500; i++) assert.equal(pet.event("report.ready"), true);
    t.mock.timers.tick(749);
    assert.equal(pet.getState().action, "nod");
    t.mock.timers.tick(1);
    assert.equal(pet.getState().action, null);
    for (const mode of ["setPaused", "setHidden", "setReducedMotion", "suspend"]) {
      pet[mode](true);
      assert.equal(pet.event("report.ready"), false);
      pet[mode](false);
    }
    pet.stop();
    assert.equal(pet.event("report.ready"), false);
    const stopped = pet.getState();
    t.mock.timers.tick(60000);
    assert.equal(pet.getState(), stopped);
  }
});
