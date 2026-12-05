#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { readSkin } from "../src/skin.js";

const path = process.argv[2];
if (!path) {
  console.error("Usage: node tools/validate-skin.mjs path/to/skin.json");
  process.exitCode = 1;
} else {
  try {
    const skin = readSkin(JSON.parse(await readFile(path, "utf8")));
    console.log(
      skin.name +
        ": " +
        skin.bones.length +
        " bones, " +
        skin.parts.length +
        " parts, " +
        Object.keys(skin.actions).length +
        " actions. Valid.",
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
