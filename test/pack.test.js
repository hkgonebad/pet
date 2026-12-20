import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readPack } from "../demo/pack.js";
import { blankSkin, spriteSkin } from "../src/editor.js";
import { sampleAction } from "../src/skin.js";
import { zipFiles } from "../tools/pack-fixture.mjs";

const pet = blankSkin();
const second = { ...pet, id: "second" };
const open = (bytes) => readPack(new Blob([bytes]));
test("a local pack loads all stored or deflated skins, including nested files", async () => {
  for (const method of [0, 8]) {
    const pets = await open(zipFiles({ "./pets/one.json": pet, "two.JSON": second }, method));
    assert.deepEqual(
      pets.map((p) => p.id),
      [pet.id, second.id],
    );
  }
});
test("packs reject unsafe files, links, duplicates, bad skins, large entries and broken data", async () => {
  for (const bad of [
    { "../one.json": pet },
    { "one.js": pet },
    { "one.json": pet, "two.json": pet },
    { "one.json": pet, "two.json": { version: 2 } },
    { "one.json": spriteSkin({ href: "https://example.test/sheet.webp" }) },
    { "one.json": "a".repeat(1048576) },
  ])
    await assert.rejects(open(zipFiles(bad)));
  const bytes = zipFiles({ "file.json": pet }, 0);
  await assert.rejects(open(bytes.subarray(0, -2)));
  bytes[43] ^= 1;
  await assert.rejects(open(bytes), /Damaged/);
  const compressed = zipFiles({ "file.json": pet });
  const pos = compressed.readUInt32LE(compressed.length - 6);
  compressed.writeUInt32LE(16, pos + 24);
  await assert.rejects(open(compressed), /limit/);
  await assert.rejects(readPack("../secrets"), /Invalid pack/);
  await assert.rejects(readPack("https://example.test"), /Invalid pack/);
});
test("the Pages fan gallery keeps all 102 signatures and artwork notices", async () => {
  const pets = await open(readFileSync(new URL("../packs/pet-moves-102.zip", import.meta.url)));
  assert.equal(pets.length, 102);
  for (const skin of pets) {
    assert(skin.actions[skin.nature.signature]);
    assert.match(skin.credit.license, /Character rights belong to their owners/);
    const poses = skin.actions[skin.nature.signature].frames.map(({ at }) =>
      JSON.stringify(sampleAction(skin, skin.nature.signature, at)),
    );
    assert(new Set(poses).size > 1, skin.id + " must move");
  }
});
