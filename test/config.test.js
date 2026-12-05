import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { readConfig } from "../src/config.js";

test("public config validates real frame bounds and refuses server secrets", async () => {
  const config = JSON.parse(await readFile(new URL("../settings.example.json", import.meta.url)));
  const parsed = readConfig(config);
  assert.equal(parsed.name, "Pet");
  assert.equal(parsed.avatar.frames.thinking, 0);
  assert.throws(() => readConfig({ ...config, apiKey: "private" }), /Unknown public/);
  assert.throws(() => readConfig({ ...config, provider: {} }), /Unknown public/);
  assert.throws(() => readConfig({ ...config, side: "middle" }), /side/);
  for (const src of ["javascript:alert(1)", "//other.test/a.png", "data:image/svg+xml,anything"]) {
    assert.throws(
      () => readConfig({ ...config, avatar: { ...config.avatar, src } }),
      /Avatar must/,
    );
  }
  for (const frame of [-1, 1, 0.5, NaN]) {
    assert.throws(
      () =>
        readConfig({
          ...config,
          avatar: { ...config.avatar, frames: { ...config.avatar.frames, thinking: frame } },
        }),
      /valid frame/,
    );
  }
  const fourFrames = readConfig({
    ...config,
    avatar: {
      ...config.avatar,
      columns: 4,
      frames: { idle: 0, greeting: 1, thinking: 2, talking: 3 },
    },
  });
  assert.equal(fourFrames.avatar.frames.talking, 3);
});
