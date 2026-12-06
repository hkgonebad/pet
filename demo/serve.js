import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { addJoint, blankSkin, imageSkin, removeJoint, spriteSkin } from "../src/editor.js";
import { editGuide } from "../src/guide.js";
import { makeSkin, presets } from "../src/presets.js";
import { readSkin } from "../src/skin.js";
import { hasGallery, siteFiles } from "../tools/site-files.mjs";
import {
  changeStudioProvider,
  draftWithStudioProvider,
  loadStudioProvider,
  studioProviderStatus,
} from "./provider-settings.js";

const { characters, makeCharacter } = hasGallery
  ? await import("./characters.js")
  : {
      characters: presets.map((preset) => ({ ...preset, category: "original" })),
      makeCharacter: makeSkin,
    };

const types = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
  json: "application/json",
};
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
      if (req.method === "GET" && path === "/api/characters")
        return send(200, {
          characters: characters.map(({ id, name, category }) => ({ id, name, category })),
        });
      if (req.method !== "POST" || !["/api/ai", "/api/ai/settings", "/api/pet"].includes(path))
        return send(404, { error: "Unknown pet endpoint." });
      if (path === "/api/ai/settings" && req.headers.origin !== `http://${req.headers.host}`)
        return send(403, { error: "Open AI settings from this local studio." });
      if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json")
        return send(415, { error: "Send application/json." });
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > (path === "/api/ai/settings" ? 16384 : 1200000))
          return send(413, { error: "Request is too large." });
        chunks.push(chunk);
      }
      const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (!input || typeof input !== "object" || Array.isArray(input))
        throw new TypeError("Send a JSON object.");
      if (path === "/api/ai/settings") return send(200, await changeStudioProvider(input));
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
        case "remove-limb":
          result = removeJoint(readSkin(skin), id);
          break;
        case "add-limb":
          result = addJoint(readSkin(skin), parent, id, shape);
          break;
        default:
          throw new TypeError(
            "Choose create, character, validate, sprite, image, remove-limb or add-limb.",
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
  const file = siteFiles.get(path === "/" ? "index.html" : path.slice(1));
  if (!["GET", "HEAD"].includes(req.method) || !file) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  try {
    const body = await readFile(new URL(`../${file}`, import.meta.url));
    res.writeHead(200, {
      "Content-Type": `${types[file.split(".").pop()]}; charset=utf-8`,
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
  } catch {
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
