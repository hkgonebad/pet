import assert from "node:assert/strict";
import test from "node:test";
import { createPetState } from "../src/behavior.js";
import { draftSkin } from "../src/edit-server.js";
import {
  addJoint,
  blankSkin,
  countFields,
  imageSkin,
  polygonPath,
  removeJoint,
  spriteSkin,
} from "../src/editor.js";
import { readPose, readSkin, sampleAction } from "../src/skin.js";
import { hasGallery } from "../tools/site-files.mjs";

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

test("All profiles have real editable values and different default reactions", {
  skip: !hasGallery,
}, async () => {
  const { characters, makeCharacter } = await import("../demo/characters.js");
  const { setNature } = await import("../demo/nature.js");
  const sprite = spriteSkin({ href: "/test.png", columns: 4, rows: 1 });
  assert.equal(sampleAction(setNature(sprite, "proud"), "idle", 0.25).parts.picture.frame, 1);
  for (const character of characters)
    assert.ok(countFields(makeCharacter(character.id)) >= 300, character.id);
  const vader = makeCharacter("ref-vader"),
    yoda = makeCharacter("ref-yoda"),
    vegeta = makeCharacter("ref-vegeta");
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
});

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
