import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const npm = process.env.npm_execpath;
if (!npm) throw new Error("Run npm run verify:package.");
const run = (args, cwd = root) =>
  execFileSync(process.execPath, [npm, ...args], {
    cwd,
    stdio: "pipe",
    timeout: 120000,
    maxBuffer: 5e6,
  });
const [pack] = JSON.parse(run(["pack", "--json", "--cache", resolve(".npm-cache")]).toString());
assert.equal(pack.version, JSON.parse(readFileSync("package.json")).version);
for (const { path } of pack.files) {
  assert(!/^(demo|avatars|docs|packs|test|node_modules)\//.test(path), `Unexpected file: ${path}`);
  assert(
    !/hk-skin|wipe-bot|pop-culture|\.env|\.(?:zip|tgz|log)$/.test(path),
    `Unexpected release file: ${path}`,
  );
  assert(
    !path.startsWith("src/companion/") || path.endsWith("/styles.css"),
    `Duplicate source: ${path}`,
  );
}
assert(pack.files.some((f) => f.path === "lib/companion/browser/lifecycle.js"));
mkdirSync(".pack-check", { recursive: true });
const consumer = mkdtempSync(resolve(".pack-check/consumer-"));
writeFileSync(resolve(consumer, "package.json"), JSON.stringify({ private: true, type: "module" }));
run(
  [
    "install",
    resolve(pack.filename),
    "--omit=dev",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    "--cache",
    resolve(".npm-cache"),
  ],
  consumer,
);
writeFileSync(
  resolve(consumer, "check.mjs"),
  `import assert from 'node:assert/strict';
import {createPet, makeSkin, getControls, readCommand} from '@hkgonebad/pet';
import {createBrowserPet} from '@hkgonebad/pet/companion/browser';
import {definePetElement} from '@hkgonebad/pet/element';
import {createHeldMotion} from '@hkgonebad/pet/companion/heldMotion';
assert.equal(typeof createPet,'function'); assert.equal(typeof definePetElement,'function');
const skin = makeSkin(); assert.equal(getControls(skin).bones.length,37);
assert.equal(typeof createBrowserPet,'function'); assert.equal(typeof createHeldMotion,'function');
assert.equal(readCommand(skin,{action:'wave'}).action,'wave');`,
);
execFileSync(process.execPath, ["check.mjs"], { cwd: consumer, stdio: "inherit" });
const installed = resolve(consumer, "node_modules/@hkgonebad/pet");
const manifest = JSON.parse(readFileSync(resolve(installed, "package.json")));
assert(manifest.dependencies["@modelcontextprotocol/server"]);
const packedPaths = new Set(pack.files.map((file) => file.path));
for (const entry of Object.values(manifest.exports)) {
  for (const target of typeof entry === "string" ? [entry] : Object.values(entry))
    assert(packedPaths.has(target.slice(2)), `Missing published export: ${target}`);
}
for (const name of Object.keys(manifest.dependencies))
  assert(!/vibewipes|awzdina/i.test(name), `Unexpected host dependency: ${name}`);
for (const path of packedPaths) {
  if (!(path.startsWith("src/") || path.startsWith("lib/")) || !/\.[jt]sx?$/.test(path)) continue;
  const source = readFileSync(resolve(installed, path), "utf8");
  assert(
    !/@vibewipes\/|vibewipes:pet:|wipeBotSkin|awzdina/i.test(source),
    `Product code in ${path}`,
  );
}
execFileSync(process.execPath, ["--test", "test/mcp.test.js"], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, PET_MCP_ENTRY: resolve(installed, "tools/mcp.mjs") },
});
console.log(
  `Verified ${pack.filename}: ${pack.files.length} files, ${pack.size} bytes, clean consumer and installed MCP.`,
);
console.log(`Integrity: ${pack.integrity}`);
