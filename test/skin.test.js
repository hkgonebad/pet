import assert from "node:assert/strict";
import test from "node:test";
import { makeSkin, presets } from "../src/presets.js";
import { commandFromText } from "../src/rig.js";
import { readPose, readSkin, sampleAction } from "../src/skin.js";

test("the skin limit counts UTF-8 bytes", () => {
  assert.throws(() => readSkin({ name: "猫".repeat(350000) }), /larger than 1 MB/);
});

test("all 48 original presets have bounded actions and working face/finger controls", () => {
  assert.equal(presets.length, 48);
  assert.equal(new Set(presets.map((p) => p.id)).size, 48);
  for (const preset of presets) {
    const skin = makeSkin(preset.id);
    assert.equal(skin.bones.length, 37);
    for (const name of Object.keys(skin.actions)) {
      for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
        const pose = sampleAction(skin, name, progress);
        for (const bone of skin.bones) {
          assert.ok(
            pose.bones[bone.id].rotate >= bone.min && pose.bones[bone.id].rotate <= bone.max,
          );
        }
      }
    }
    assert.equal(sampleAction(skin, "wave", 0.5).bones["right-arm"].rotate, -140);
    assert.equal(skin.expressions.smile.parts.teeth.opacity, 1);
    assert.equal(skin.outfits.casual.parts.coat.opacity, 0);
    assert.deepEqual(
      readPose(skin, { bones: { "left-index-tip": { rotate: 50 } } }).bones["left-index-tip"],
      { rotate: 50 },
    );
  }
});
test("easing is opt-in and keeps the authored poses", () => {
  const skin = makeSkin();
  const wave = skin.actions.wave;
  const angle = (t) => sampleAction(skin, "wave", t).bones["right-arm"].rotate;
  assert.equal(angle(0.125), -21.875);
  assert.equal(angle(0.5), -140);
  delete wave.smooth;
  assert.equal(angle(0.125), -35);
  wave.line = "A".repeat(140);
  assert.equal(readSkin(skin).actions.wave.line, wave.line);
});
test("untrusted skin and pose data reject code, bad trees, out-of-range joints and unknown controls", () => {
  const change = (fn) => {
    const skin = makeSkin();
    fn(skin);
    assert.throws(() => readSkin(skin));
  };
  change((s) => (s.actions.wave.smooth = "false"));
  change((s) => (s.actions.wave.line = "ok\nnext line"));
  change((s) => (s.actions.wave.line = "A".repeat(141)));
  change((s) => (s.parts[0].attrs.onclick = "alert(1)"));
  change((s) => (s.parts[0].attrs.fill = "url(https://evil.example)"));
  change((s) => (s.bones[0].parent = "head"));
  change((s) => (s.bones[0].id = "constructor"));
  change((s) => (s.actions.wave.frames[1].pose.bones["right-arm"].rotate = 999));
  change((s) => (s.actions.wave.frames[1].at = 0));
  change((s) => (s.apiKey = "must-not-be-public"));
  change((s) => {
    s.parts[0].shape = "image";
    s.parts[0].attrs = { href: "javascript:alert(1)" };
  });
  const skin = makeSkin();
  assert.throws(() => readPose(skin, { bones: { head: { x: 10 } } }));
  assert.throws(() => readPose(skin, { parts: { missing: { opacity: 1 } } }));
  assert.throws(() => sampleAction(skin, "constructor", 0));
  assert.deepEqual(commandFromText("please wave", skin), { action: "wave" });
  assert.throws(() => commandFromText("delete everything", skin));
});
