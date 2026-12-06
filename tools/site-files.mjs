import { existsSync } from "node:fs";

export const hasGallery = existsSync(new URL("../demo/characters.js", import.meta.url));

// The settings page is public. Provider code, configuration and keys stay on the server.
export const siteFiles = new Map([
  ["index.html", hasGallery ? "demo/index.html" : "demo/embed.html"],
  ...(hasGallery
    ? [
        "studio.js",
        "studio.css",
        "characters.js",
        "identity.js",
        "details.js",
        "machines.js",
        "nature.js",
        "edit.js",
        "hk-skin.json",
      ].map((name) => [`demo/${name}`, `demo/${name}`])
    : []),
  ...[
    "mount",
    "element",
    "behavior",
    "menu",
    "settings",
    "skin",
    "rig",
    "command",
    "attention",
    "presets",
    "guide",
    "editor",
    "world",
  ].map((name) => [`src/${name}.js`, `src/${name}.js`]),
  ["embed.html", "demo/embed.html"],
  ["ai-settings.html", "demo/ai-settings.html"],
  ["demo/ai-settings.css", "demo/ai-settings.css"],
  ["demo/ai-settings.js", "demo/ai-settings.js"],
  ...(hasGallery ? [["avatars/pop-culture-catalog.json", "avatars/pop-culture-catalog.json"]] : []),
]);
