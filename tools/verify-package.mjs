import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";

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
// Keep the test app outside the repo so it cannot load our dev dependencies.
const scratch = resolve(tmpdir());
const consumer = mkdtempSync(resolve(scratch, "pet-consumer-"));
assert.equal(dirname(consumer), scratch);
process.once("exit", () => rmSync(consumer, { recursive: true, force: true, maxRetries: 3 }));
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
import {createPet, createPetState, createGestures, spriteSkin, addEffect, makeSkin, makeStarter, starters, getControls, readCommand, saveMove, setSignature} from '@hkgonebad/pet';
assert.equal(typeof createGestures,'function');
assert.equal(spriteSkin({href:'/pets.webp',columns:2,moves:{wave:[0,1]}}).actions.wave.frames.length,3);
import {createBrowserPet} from '@hkgonebad/pet/companion/browser';
import {definePetElement} from '@hkgonebad/pet/element';
import {createHeldMotion} from '@hkgonebad/pet/companion/heldMotion';
assert(import.meta.resolve('@hkgonebad/pet/inline').endsWith('/src/inline.js'));
assert.equal(typeof createPet,'function'); assert.equal(typeof definePetElement,'function');
assert.equal(starters.length,56); assert.equal(makeStarter('cat').bodyRoles.feet.length,4);
const pet = createPetState(['default'], {feelingChanges: {'task.error': {trust: 2}}});
pet.start(); assert(pet.feel('task.error')); assert.equal(pet.getState().feelings.trust,52); pet.stop();
const skin = makeSkin(); assert.equal(getControls(skin).bones.length,37);
assert.equal(addEffect(skin,'left-hand','wave',1,'pulse').bones.at(-1).parent,'left-hand');
assert.equal(setSignature(saveMove(skin,'hello',skin.actions.wave),'hello').behavior.events['task.done'],'hello');
assert.equal(typeof createBrowserPet,'function'); assert.equal(typeof createHeldMotion,'function');
assert.equal(readCommand(skin,{action:'wave'}).action,'wave');`,
);
execFileSync(process.execPath, ["check.mjs"], { cwd: consumer, stdio: "inherit" });
const installed = resolve(consumer, "node_modules/@hkgonebad/pet");
const manifest = JSON.parse(readFileSync(resolve(installed, "package.json")));
const optionalTools = ["@modelcontextprotocol/server", "zod"];
for (const name of optionalTools) {
  assert(manifest.peerDependenciesMeta[name].optional);
  assert(
    !existsSync(resolve(consumer, "node_modules", name)),
    "MCP installed in a runtime-only app",
  );
}
// Apps with Zod 3 can use the runtime without upgrading for the editor.
assert.equal(manifest.peerDependencies.zod, "*");
const mcp = resolve(installed, "tools/mcp.mjs");
const missing = spawnSync(process.execPath, [mcp], {
  cwd: consumer,
  encoding: "utf8",
  timeout: 5000,
});
assert.equal(missing.status, 1, missing.stderr);
assert.match(missing.stderr, /npm install -D @modelcontextprotocol\/server@.* zod@/);
run(
  [
    "install",
    ...optionalTools.map((name) => name + "@" + manifest.devDependencies[name]),
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    "--cache",
    resolve(".npm-cache"),
  ],
  consumer,
);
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
    !/@vibewipes\/|vibewipes:pet:|wipeBotSkin|awzdina|hk-og|fold-logo/i.test(source),
    `Product code in ${path}`,
  );
}
execFileSync(process.execPath, ["--test", "test/mcp.test.js"], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, PET_MCP_ENTRY: mcp },
});
console.log(
  `Verified ${pack.filename}: ${pack.files.length} files, ${pack.size} bytes, clean consumer and installed MCP.`,
);
console.log(`Integrity: ${pack.integrity}`);
