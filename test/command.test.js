import assert from "node:assert/strict";
import test from "node:test";
import { getControls, readCommand } from "../src/command.js";
import { addJoint } from "../src/editor.js";
import { makeSkin } from "../src/presets.js";

test("commands cover every joint, reject invalid changes and accept a host-added limb", () => {
  const skin = addJoint(makeSkin(), "root", "extra-wing", "ellipse");
  const controls = getControls(skin);
  assert.equal(controls.bones.length, skin.bones.length);
  for (const bone of skin.bones) {
    const rotate = (bone.min + bone.max) / 2;
    const command = readCommand(skin, {
      pose: { bones: { [bone.id]: { rotate, scaleX: 1.2, scaleY: 0.8 } } },
    });
    assert.equal(command.pose.bones[bone.id].rotate, rotate);
  }
  const before = JSON.stringify(skin);
  assert.throws(() =>
    readCommand(skin, { action: "wave", pose: { bones: { "extra-wing": { rotate: 99999 } } } }),
  );
  assert.throws(() => readCommand(skin, { action: "missing" }));
  assert.equal(readCommand(skin, { action: "wave", duration: 5000 }).duration, 5000);
  for (const duration of [99, 60001, NaN, "100", 100.5, null])
    assert.throws(() => readCommand(skin, { action: "wave", duration }));
  assert.throws(() => readCommand(skin, { duration: 200 }));
  assert.throws(() => readCommand(skin, { run: "code" }));
  assert.equal(JSON.stringify(skin), before);
});
