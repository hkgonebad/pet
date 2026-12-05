/** Server-only draft generation. The host reviews the result before applying it. */

import { editGuide } from "./guide.js";
import { createProvider } from "./server.js";
import { readSkin } from "./skin.js";

export async function draftSkin(config, input, options = {}) {
  const skin = readSkin(input.skin);
  if (typeof input.request !== "string" || !input.request.trim() || input.request.length > 4000)
    throw new TypeError("Describe the change in 1 to 4000 characters.");
  // Image bytes stay with the host. Text providers edit image placement, not image pixels.
  const images = new Map();
  function visit(value, change) {
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      if (key === "href" && typeof child === "string") value[key] = change(child);
      else visit(child, change);
    }
  }
  visit(skin, (href) => {
    const token = `/pet-source/image-${images.size}`;
    images.set(token, href);
    return token;
  });
  const provider = createProvider(config, options);
  let output = "";
  for await (const event of provider({
    messages: [
      { role: "system", content: editGuide },
      { role: "user", content: JSON.stringify({ request: input.request, skin }) },
    ],
    signal: options.signal,
  })) {
    if (event.type === "text") output += event.text;
    if (output.length > 1048576) throw new Error("The AI draft exceeds 1 MB.");
  }
  const draft = readSkin(
    JSON.parse(
      output
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, ""),
    ),
  );
  visit(draft, (href) => {
    if (images.has(href)) return images.get(href);
    if (href.startsWith("/pet-source/"))
      throw new TypeError(
        "The AI changed an image reference. Keep its source placeholder unchanged.",
      );
    return href;
  });
  return readSkin(draft);
}
