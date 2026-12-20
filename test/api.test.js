import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import test from "node:test";
import { hasGallery } from "../tools/site-files.mjs";

async function startStudio(t, settingsFile, secret) {
  const child = spawn(process.execPath, ["demo/serve.js"], {
    cwd: new URL("..", import.meta.url),
    env: {
      ...process.env,
      PORT: "0",
      PET_AI_CONFIG: "",
      PET_STUDIO_SETTINGS_FILE: settingsFile,
      PET_STUDIO_SECRET: secret,
    },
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
  return {
    url,
    async stop() {
      const done = once(child, "exit");
      child.kill();
      await done;
    },
  };
}

test("local API builds skins, guards access and restores encrypted provider settings", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "pet-studio-test-"));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const settingsFile = join(dir, "provider.enc");
  // Exercise Windows account protection on Windows and the server secret on Linux/macOS.
  const secret = process.platform === "win32" ? "" : "a".repeat(64);
  const first = await startStudio(t, settingsFile, secret);
  let { url } = first;
  assert.match(await (await fetch(url + "/studio.html")).text(), /<body data-local/);
  const pack = await fetch(url + "/packs/pet-moves-102.zip");
  assert.equal(pack.headers.get("content-type"), "application/zip");
  assert.deepEqual(
    Buffer.from(await pack.arrayBuffer()),
    await readFile(new URL("../packs/pet-moves-102.zip", import.meta.url)),
  );
  assert.equal((await fetch(url + "/packs/missing.zip")).status, 404);
  const noProvider = { source: "none", storage: "persistent", unreadable: false };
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
  const rules = { "task.error": { comfort: -4, trust: 2 } };
  const sprite = await post("/api/pet", {
    operation: "sprite",
    options: { href: "/body.webp", columns: 3, moves: { idle: 0, wave: [1, 2] } },
  });
  assert.equal((await sprite.json()).skin.actions.wave.frames[1].pose.parts.picture.frame, 2);
  const validated = await post("/api/pet", {
    operation: "validate",
    skin: { ...skin, behavior: { ...skin.behavior, feelingChanges: rules } },
  });
  assert.deepEqual((await validated.json()).skin.behavior.feelingChanges, rules);
  const effect = await post("/api/pet", {
    operation: "add-effect",
    skin,
    parent: skin.bones[0].id,
    move: "idle",
    frame: 0,
    effect: "pulse",
  });
  assert.equal((await effect.json()).skin.parts.at(-1).attrs.opacity, 0);
  const savedMove = await post("/api/pet", {
    operation: "save-move",
    skin,
    id: "test-move",
    clip: skin.actions[skin.nature.signature],
  });
  assert.equal(savedMove.status, 200);
  const edited = await post("/api/pet", {
    operation: "set-signature",
    skin: (await savedMove.json()).skin,
    id: "test-move",
  });
  assert.equal((await edited.json()).skin.behavior.events["task.done"], "test-move");
  assert.equal(
    (await post("/api/pet", { operation: "save-move", skin, id: "idle", clip: skin.actions.idle }))
      .status,
    400,
  );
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
  const settings = "/api/ai/settings";
  const change = (input) => post(settings, input, { origin: url });
  const savedSettings = () => fetch(url + settings).then((response) => response.json());
  assert.deepEqual(await savedSettings(), noProvider);
  assert.equal((await post(settings, { operation: "disconnect" })).status, 403);
  assert.equal(
    (await post(settings, { operation: "disconnect" }, { origin: "https://example.com" })).status,
    403,
  );

  const requests = [];
  const provider = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    requests.push({ auth: req.headers.authorization, path: req.url, body });
    if (body.model === "denied") {
      res.writeHead(401).end("Private provider response");
      return;
    }
    const reply = body.instructions?.startsWith("Write a fresh")
      ? "That was close!"
      : body.instructions
        ? JSON.stringify({ ...JSON.parse(body.input[0].content).skin, name: "Reviewed draft" })
        : "OK";
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.end(
      `data: ${JSON.stringify({ type: "response.output_text.delta", delta: reply })}\n\ndata: {"type":"response.completed"}\n\n`,
    );
  });
  t.after(() => provider.close());
  await new Promise((resolve) => provider.listen(0, "127.0.0.1", resolve));
  const endpoint = `http://127.0.0.1:${provider.address().port}/v1/responses`;
  const config = { protocol: "responses", endpoint, model: "test-model", key: "test-secret" };
  const invalid = await change({ ...config, operation: "save", endpoint: "http://example.com" });
  assert.equal(invalid.status, 400);
  const denied = await change({ ...config, operation: "test", model: "denied" });
  assert.equal(denied.status, 400);
  assert.deepEqual(await denied.json(), { error: "Provider request failed (HTTP 401)." });
  const checked = await change({ ...config, operation: "test" });
  assert.equal(checked.status, 200);
  assert.deepEqual(await checked.json(), { connected: true });
  assert.equal(requests[1].auth, "Bearer test-secret");
  assert.equal(requests[1].body.model, "test-model");
  assert.equal(requests[1].body.stream, true);
  assert.equal(
    Object.hasOwn(requests[1].body, "instructions") && !!requests[1].body.instructions,
    false,
  );
  assert.deepEqual(await savedSettings(), noProvider);

  const saved = await change({ ...config, operation: "save" });
  assert.equal(saved.status, 200);
  assert.equal(saved.headers.get("cache-control"), "no-store");
  const expectedSettings = {
    source: "saved",
    storage: "persistent",
    protocol: "responses",
    endpoint,
    model: "test-model",
  };
  assert.deepEqual(await saved.json(), expectedSettings);
  assert.deepEqual(await savedSettings(), expectedSettings);
  assert.equal(requests.length, 2, "Saving must not contact the provider");
  const encrypted = await readFile(settingsFile);
  for (const value of [config.key, config.model, config.endpoint])
    assert.ok(!encrypted.includes(value));
  await first.stop();
  const restarted = await startStudio(t, settingsFile, secret);
  url = restarted.url;
  assert.deepEqual(await savedSettings(), expectedSettings);
  assert.equal(requests.length, 2, "Restarting must not contact the provider");
  const draft = await post("/api/ai", { skin, request: "Change name" });
  assert.equal(draft.status, 200);
  assert.equal((await draft.json()).skin.name, "Reviewed draft");
  assert.equal(requests[2].auth, "Bearer test-secret");

  const retained = await change({ ...config, operation: "test", key: "" });
  assert.equal(retained.status, 200);
  assert.equal(requests[3].auth, "Bearer test-secret");
  const otherEndpoint = await change({
    ...config,
    operation: "test",
    endpoint: `${endpoint}-other`,
    key: "",
  });
  assert.equal(otherEndpoint.status, 200);
  assert.equal(requests[4].path, "/v1/responses-other");
  assert.equal(requests[4].auth, undefined);
  const dialogue = { name: "Orbit", move: "discharge", mood: "focused", traits: "Careful" };
  assert.equal((await post("/api/line", dialogue)).status, 403);
  assert.equal(
    (await post("/api/line", { ...dialogue, voice: "missing" }, { origin: url })).status,
    400,
  );
  const result = await post("/api/line", { ...dialogue, ignored: "private" }, { origin: url });
  assert.deepEqual(await result.json(), { line: "That was close!" });
  assert.deepEqual(JSON.parse(requests.at(-1).body.input[0].content), dialogue);
  const voices = await (await fetch(url + "/api/voices")).json();
  if (!hasGallery) assert.deepEqual(voices, []);
  if (voices.length) {
    const profile = voices.at(-1);
    assert.deepEqual(Object.keys(profile), ["id", "name"]);
    const voiced = await post("/api/line", { ...dialogue, voice: profile.id }, { origin: url });
    assert.equal(voiced.status, 200);
    const sent = JSON.parse(requests.at(-1).body.input[0].content).voice;
    assert.equal(sent.name, profile.name);
    assert(sent.voice && sent.traits && sent.reaction && !sent.sources);
  }
  assert.equal((await fetch(url + "/docs/character-notes/profiles.json")).status, 404);
  assert.deepEqual(await (await change({ operation: "disconnect" })).json(), noProvider);
  await assert.rejects(readFile(settingsFile), { code: "ENOENT" });
  assert.equal((await post("/api/ai", { skin, request: "Change name" })).status, 503);
  for (const path of [
    "/demo/provider-settings.js",
    "/demo/provider-store.js",
    "/src/server.js",
    "/src/edit-server.js",
    "/server.example.json",
    "/.env",
    "/tools/mcp.mjs",
  ])
    assert.equal((await fetch(url + path)).status, 404);
  for (const path of [
    "/src/editor.js",
    "/embed.html",
    "/api/guide",
    "/ai-settings.html",
    "/demo/ai-settings.css",
    "/demo/ai-settings.js",
  ])
    assert.equal((await fetch(url + path)).status, 200);
});
