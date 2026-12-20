import { existsSync } from "node:fs";

export const hasGallery = existsSync(new URL("../demo/characters.js", import.meta.url));

// Only Studio assets that are safe to serve as public static files.
export const publicFiles = new Map([
  ["index.html", "index.html"],
  ["studio.html", "index.html"],
  ["packs/pet-moves-102.zip", "packs/pet-moves-102.zip"],
  ["demo/playground.js", "demo/playground.js"],
  ["demo/playground.css", "demo/playground.css"],
  ["demo/edit.js", "demo/edit.js"],
  ["demo/pack.js", "demo/pack.js"],
  ["closet.html", "closet.html"],
  ["demo/closet.js", "demo/closet.js"],
  ...[
    "mount",
    "preferences",
    "wardrobe",
    "element",
    "behavior",
    "bounds",
    "menu",
    "settings",
    "skin",
    "rig",
    "command",
    "attention",
    "profiles",
    "bodies",
    "presets",
    "guide",
    "editor",
    "world",
  ].map((name) => [`src/${name}.js`, `src/${name}.js`]),
  ["embed.html", "demo/embed.html"],
]);
export const galleryFiles = [
  "studio.js",
  "studio.css",
  "characters.js",
  "identity.js",
  "details.js",
  "machines.js",
  "nature.js",
  "move-kit.js",
  "signature.js",
  "anime-moves.js",
  "toon-moves.js",
  "comic-moves.js",
  "game-moves.js",
  "space-moves.js",
  "hero-moves.js",
  "hk-skin.json",
]
  .map((name) => "demo/" + name)
  .concat("avatars/pop-culture-catalog.json");
export const localFiles = ["ai-settings.html", "demo/ai-settings.css", "demo/ai-settings.js"];
export const siteFiles = new Map(publicFiles);
for (const path of localFiles) siteFiles.set(path, path.includes("/") ? path : "demo/" + path);
if (hasGallery) {
  siteFiles.set("index.html", "demo/index.html");
  for (const name of galleryFiles) siteFiles.set(name, name);
}
