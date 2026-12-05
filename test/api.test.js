import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { request as httpRequest } from "node:http";
import { createInterface } from "node:readline";
import test from "node:test";
import { hasGallery } from "../tools/site-files.mjs";

test("local API builds skins, rejects cross-site requests and keeps server files private", async (t) => {
  const child = spawn(process.execPath, ["demo/serve.js"], {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, PORT: "0", PET_AI_CONFIG: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(() => child.kill());
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Local server did not start")), 5000);
    createInterface({ input: child.stdout }).on("line", (line) => {
      if (line.startsWith("Pet stage: ")) {
        clearTimeout(timer);
        resolve(line.slice(11));
      }
    });
    child.once("error", reject);
  });
  const post = (path, body, headers = {}) =>
    fetch(url + path, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  const made = await post("/api/pet", {
    operation: "character",
    id: hasGallery ? "ref-vegeta" : "moss-wizard",
  });
  assert.equal(made.status, 200);
  const { skin } = await made.json();
  assert.equal(skin.id, hasGallery ? "ref-vegeta" : "moss-wizard");
  const bad = await post("/api/pet", { operation: "validate", skin: { version: 99 } });
  assert.equal(bad.status, 400);
  const cross = await post("/api/pet", { operation: "create" }, { origin: "https://evil.example" });
  assert.equal(cross.status, 403);
  const hostStatus = await new Promise((resolve, reject) => {
    const request = httpRequest(
      url + "/api/guide",
      { headers: { host: "evil.example" } },
      (response) => {
        response.resume();
        resolve(response.statusCode);
      },
    );
    request.on("error", reject);
    request.end();
  });
  assert.equal(hostStatus, 403);
  const noKey = await post("/api/ai", { skin, request: "Change colour" });
  assert.equal(noKey.status, 503);
  for (const path of [
    "/src/server.js",
    "/src/edit-server.js",
    "/server.example.json",
    "/.env",
    "/tools/mcp.mjs",
  ])
    assert.equal((await fetch(url + path)).status, 404);
  for (const path of ["/src/editor.js", "/embed.html", "/api/guide"])
    assert.equal((await fetch(url + path)).status, 200);
});
