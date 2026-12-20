import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import test from "node:test";
import manifest from "../package.json" with { type: "json" };

test("MCP stdio handshake, discovery, sprite build and invalid skin reply", async (t) => {
  const child = spawn(process.execPath, [process.env.PET_MCP_ENTRY || "tools/mcp.mjs"], {
    cwd: new URL("..", import.meta.url),
    stdio: ["pipe", "pipe", "pipe"],
  });
  t.after(() => child.kill());
  const pending = new Map();
  let id = 0,
    errors = "";
  child.stderr.on("data", (b) => {
    errors += b;
  });
  createInterface({ input: child.stdout }).on("line", (line) => {
    const message = JSON.parse(line);
    pending.get(message.id)?.(message);
  });
  const request = (method, params) =>
    new Promise((resolve, reject) => {
      const key = ++id,
        timer = setTimeout(() => reject(new Error(`MCP timeout: ${errors}`)), 5000);
      pending.set(key, (result) => {
        clearTimeout(timer);
        pending.delete(key);
        resolve(result);
      });
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: key, method, params }) + "\n");
    });
  const init = await request("initialize", {
    protocolVersion: "2026-07-28",
    capabilities: {},
    clientInfo: { name: "pet-test", version: "1" },
  });
  assert.equal(init.result.serverInfo.name, "pet");
  assert.equal(init.result.serverInfo.version, manifest.version);
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
  const list = await request("tools/list", {});
  assert.equal(list.result.tools.length, 15);
  const gallery = await request("tools/call", { name: "list_pets", arguments: {} });
  const entries = JSON.parse(gallery.result.content[0].text);
  assert.equal(entries.length, 56);
  const bird = await request("tools/call", { name: "get_pet", arguments: { id: "bird" } });
  assert.equal(JSON.parse(bird.result.content[0].text).bodyRoles.hands[0], "wing-left");
  const result = await request("tools/call", {
    name: "build_sprite_pet",
    arguments: {
      href: "/sheet.png",
      columns: 4,
      rows: 1,
      extraSheets: [{ href: "/steps.png", columns: 2, rows: 1 }],
      moves: { idle: 0, wave: [1, 2, 3], walk: { sheet: 1, frames: [0, 1] } },
    },
  });
  const sprite = JSON.parse(result.result.content[0].text);
  assert.equal(sprite.parts[0].shape, "sprite");
  assert.equal(sprite.actions.walk.frames[1].pose.parts["picture-1"].frame, 1);
  const starter = await request("tools/call", { name: "get_pet", arguments: { id: "moon-pilot" } });
  const skin = JSON.parse(starter.result.content[0].text);
  const effect = await request("tools/call", {
    name: "add_effect",
    arguments: { skin, parent: "right-hand", move: "wave", frame: 1, effect: "spark" },
  });
  assert.equal(
    JSON.parse(effect.result.content[0].text).actions.wave.frames[1].pose.parts.spark.opacity,
    1,
  );
  const saved = await request("tools/call", {
    name: "save_move",
    arguments: { skin, name: "greet", clip: skin.actions.wave },
  });
  const edited = JSON.parse(saved.result.content[0].text);
  assert.deepEqual(edited.actions.greet, skin.actions.wave);
  const signature = await request("tools/call", {
    name: "set_signature",
    arguments: { skin: edited, name: "greet" },
  });
  assert.equal(JSON.parse(signature.result.content[0].text).behavior.events["task.done"], "greet");
  const controls = await request("tools/call", { name: "get_controls", arguments: { skin } });
  assert.equal(JSON.parse(controls.result.content[0].text).bones.length, skin.bones.length);
  const command = await request("tools/call", {
    name: "validate_command",
    arguments: { skin, command: { pose: { bones: { "right-index-tip": { rotate: 30 } } } } },
  });
  assert.equal(JSON.parse(command.result.content[0].text).pose.bones["right-index-tip"].rotate, 30);
  const badCommand = await request("tools/call", {
    name: "validate_command",
    arguments: { skin, command: { pose: { bones: { missing: { rotate: 30 } } } } },
  });
  assert.equal(badCommand.result.isError, true);
  const invalid = await request("tools/call", {
    name: "validate_pet",
    arguments: { skin: { version: 99 } },
  });
  assert.equal(invalid.result.isError, true);
});
