import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { makeStarter, starters } from "../src/bodies.js";
import {
  addEffect,
  addJoint,
  blankSkin,
  imageSkin,
  removeJoint,
  saveMove,
  setSignature,
  spriteSkin,
} from "../src/editor.js";
import { editGuide } from "../src/guide.js";
import { readSkin } from "../src/skin.js";
import { hasGallery, siteFiles } from "../tools/site-files.mjs";
import {
  changeStudioProvider,
  draftWithStudioProvider,
  loadStudioProvider,
  studioProviderStatus,
  suggestLine,
} from "./provider-settings.js";

const { characters, makeCharacter } = hasGallery
  ? await import("./characters.js")
  : {
      characters: starters.map((preset) => ({ ...preset, category: "original" })),
      makeCharacter: makeStarter,
    };

const types = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
  json: "application/json",
  zip: "application/zip",
};
// Optional local notes stay off the static file list.
const voices = hasGallery
  ? await readFile(new URL("../docs/character-notes/profiles.json", import.meta.url), "utf8")
      .then(JSON.parse)
      .catch((error) => {
        if (error.code === "ENOENT") return [];
        throw error;
      })
  : [];
const port = Number(process.env.PORT || 4321);
await loadStudioProvider();
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  if (path.startsWith("/api/")) {
    const send = (status, value) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(JSON.stringify(value));
    };
    // Local development API only. Reject cross-site calls and DNS rebinding.
    const actualPort = server.address().port;
    const allowedHosts = [`127.0.0.1:${actualPort}`, `localhost:${actualPort}`];
    if (
      !allowedHosts.includes(req.headers.host) ||
      (req.headers.origin && !allowedHosts.map((h) => `http://${h}`).includes(req.headers.origin))
    )
      return send(403, { error: "Use the local pet page or a local API client." });
    try {
      if (req.method === "GET" && path === "/api/ai/settings")
        return send(200, studioProviderStatus());
      if (req.method === "GET" && path === "/api/guide") return send(200, { guide: editGuide });
      if (req.method === "GET" && path === "/api/voices")
        return send(
          200,
          voices.map(({ id, name }) => ({ id, name })),
        );
      if (req.method === "GET" && path === "/api/characters")
        return send(200, {
          characters: characters.map(({ id, name, category }) => ({ id, name, category })),
        });
      if (
        req.method !== "POST" ||
        !["/api/ai", "/api/ai/settings", "/api/line", "/api/pet"].includes(path)
      )
        return send(404, { error: "Unknown pet endpoint." });
      if (
        ["/api/ai/settings", "/api/line"].includes(path) &&
        req.headers.origin !== `http://${req.headers.host}`
      )
        return send(403, { error: "Open AI settings from this local studio." });
      if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json")
        return send(415, { error: "Send application/json." });
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > (["/api/ai/settings", "/api/line"].includes(path) ? 16384 : 1200000))
          return send(413, { error: "Request is too large." });
        chunks.push(chunk);
      }
      const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (!input || typeof input !== "object" || Array.isArray(input))
        throw new TypeError("Send a JSON object.");
      if (path === "/api/ai/settings") return send(200, await changeStudioProvider(input));
      if (path === "/api/line") {
        const profile = voices.find(({ id }) => id === input.voice);
        if (input.voice && !profile) throw new TypeError("Unknown voice.");
        const line = await suggestLine(input, profile);
        return line
          ? send(200, { line })
          : send(503, { error: "Connect a provider in AI settings first." });
      }
      if (path === "/api/ai") {
        const skin = await draftWithStudioProvider(input);
        if (!skin)
          return send(503, { error: "Connect a provider in AI settings or use Copy AI prompt." });
        return send(200, { skin });
      }
      const { operation, skin, id, parent, shape } = input;
      let result;
      switch (operation) {
        case "validate":
          result = readSkin(skin);
          break;
        case "create":
          result = blankSkin();
          break;
        case "character":
          result = makeCharacter(id);
          break;
        case "sprite":
          result = spriteSkin(input.options);
          break;
        case "image": {
          const p = input.options;
          result = imageSkin(p.name, p.width, p.height, p.parts, p.bones);
          break;
        }
        case "add-effect":
          result = addEffect(skin, parent, input.move, input.frame, input.effect);
          break;
        case "save-move":
          result = saveMove(skin, id, input.clip, input.options);
          break;
        case "set-signature":
          result = setSignature(skin, id);
          break;
        case "remove-limb":
          result = removeJoint(readSkin(skin), id);
          break;
        case "add-limb":
          result = addJoint(readSkin(skin), parent, id, shape);
          break;
        default:
          throw new TypeError(
            "Choose create, character, validate, sprite, image, add-effect, save-move, set-signature, remove-limb or add-limb.",
          );
      }
      return send(200, { skin: result });
    } catch (error) {
      return send(400, {
        error:
          path === "/api/ai/settings" && error instanceof SyntaxError
            ? "Invalid JSON in the request or provider stream."
            : path === "/api/ai"
              ? `AI draft failed: ${error instanceof SyntaxError ? "The provider did not return valid skin JSON." : error.message}`
              : error.message,
      });
    }
  }
  const file =
    siteFiles.get(path === "/" ? "index.html" : path.slice(1)) ??
    (/^\/packs\/[a-z0-9][a-z0-9_-]{0,63}\.zip$/.test(path) ? path.slice(1) : undefined);
  if (
    file?.endsWith(".zip") &&
    ![`127.0.0.1:${server.address().port}`, `localhost:${server.address().port}`].includes(
      req.headers.host,
    )
  ) {
    res.writeHead(403);
    res.end("Use the local pet page.");
    return;
  }
  if (!["GET", "HEAD"].includes(req.method) || !file) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  try {
    let body = await readFile(new URL(`../${file}`, import.meta.url));
    if (file === "index.html")
      body = body
        .toString()
        .replace("<body>", hasGallery ? "<body data-local data-gallery>" : "<body data-local>");
    res.writeHead(200, {
      "Content-Type": file.endsWith(".zip")
        ? types.zip
        : `${types[file.split(".").pop()]}; charset=utf-8`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
      ...(file === "demo/ai-settings.html"
        ? {
            "Content-Security-Policy":
              "default-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
          }
        : {}),
    });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch (error) {
    if (error.code === "ENOENT") {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    res.writeHead(500);
    res.end("Could not read the stage file.");
  }
});
server.on("error", (error) => {
  console.error(
    error.code === "EADDRINUSE"
      ? `Port ${port} is busy. Open http://127.0.0.1:${port} or set PORT to another number.`
      : error.message,
  );
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () =>
  console.log(`Pet stage: http://127.0.0.1:${server.address().port}`),
);
