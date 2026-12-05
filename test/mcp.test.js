import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import test from "node:test";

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
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
  const list = await request("tools/list", {});
  assert.equal(list.result.tools.length, 12);
  const result = await request("tools/call", {
    name: "build_sprite_pet",
    arguments: { href: "/sheet.png", columns: 4, rows: 1 },
  });
  assert.equal(JSON.parse(result.result.content[0].text).parts[0].shape, "sprite");
  const starter = await request("tools/call", { name: "get_pet", arguments: { id: "moon-pilot" } });
  const skin = JSON.parse(starter.result.content[0].text);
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
