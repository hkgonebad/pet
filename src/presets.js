import { readSkin } from "./skin.js";

const roles = [
  "wizard",
  "astronaut",
  "ninja",
  "pirate",
  "explorer",
  "android",
  "knight",
  "ranger",
  "scientist",
  "dragon",
  "cat",
  "pilot",
];
const palettes = [
  { name: "Moss", skin: "#bb8063", hair: "#282b30", coat: "#42775b", trim: "#e4c56b" },
  { name: "Moon", skin: "#f0bf98", hair: "#ead6b5", coat: "#5b699e", trim: "#c7dcec" },
  { name: "Ember", skin: "#774e3d", hair: "#251c24", coat: "#af5144", trim: "#f3bb64" },
  { name: "Plum", skin: "#d29e80", hair: "#634b60", coat: "#835988", trim: "#e9abc4" },
];
export const presets = palettes.flatMap((palette, p) =>
  roles.map((role) => ({
    id: palette.name.toLowerCase() + "-" + role,
    name: palette.name + " " + role[0].toUpperCase() + role.slice(1),
    role,
    palette: p,
  })),
);
/** 48 original starter presets. Shared humanoid rig, 12 head styles, four palettes. No franchise artwork. */
export function makeSkin(presetId = "moss-wizard") {
  const preset = presets.find((p) => p.id === presetId);
  if (!preset) throw new TypeError("Unknown starter preset.");
  const color = palettes[preset.palette],
    bones = [],
    parts = [];
  const bone = (id, parent, x, y, min = -170, max = 170, travel = 0) =>
    bones.push({ id, parent, x, y, min, max, travel });
  const part = (id, bone, shape, attrs) => parts.push({ id, bone, shape, attrs });
  const rect = (id, bone, x, y, width, height, fill, extra = {}) =>
    part(id, bone, "rect", { x, y, width, height, rx: 3, fill, ...extra });
  const ellipse = (id, bone, cx, cy, rx, ry, fill, extra = {}) =>
    part(id, bone, "ellipse", { cx, cy, rx, ry, fill, ...extra });
  bone("root", null, 100, 156, -30, 30, 30);
  bone("hips", "root", 0, 0, -35, 35);
  rect("waist", "hips", -22, -8, 44, 22, color.coat);
  for (const [side, x] of [
    ["left", -13],
    ["right", 13],
  ]) {
    bone(side + "-thigh", "hips", x, 10, -80, 80);
    rect(side + "-pants", side + "-thigh", -10, 0, 20, 40, "#30333e");
    bone(side + "-shin", side + "-thigh", 0, 36, -80, 80);
    rect(side + "-leg", side + "-shin", -9, 0, 18, 36, "#30333e");
    bone(side + "-foot", side + "-shin", 0, 32, -35, 35);
    rect(side + "-shoe", side + "-foot", -11, 0, 24, 13, "#20222c");
  }
  bone("torso", "root", 0, -52, -35, 35, 5);
  rect("shirt", "torso", -25, -5, 50, 60, "#343642");
  part("coat", "torso", "path", {
    d: "M-27 -8 L-10 -12 L0 7 L10 -12 L27 -8 L32 67 L6 64 L0 26 L-6 64 L-32 67 Z",
    fill: color.coat,
    opacity: 1,
  });
  rect("badge", "torso", 10, 5, 8, 10, color.trim);
  for (const [side, x] of [
    ["left", -29],
    ["right", 29],
  ]) {
    bone(side + "-arm", "torso", x, 0);
    rect(side + "-sleeve", side + "-arm", -9, 0, 18, 30, color.coat);
    bone(side + "-forearm", side + "-arm", 0, 26);
    rect(side + "-cuff", side + "-forearm", -8, 0, 16, 26, color.coat);
    bone(side + "-hand", side + "-forearm", 0, 25, -90, 90);
    ellipse(side + "-palm", side + "-hand", 0, 5, 8, 10, color.skin);
    for (const [index, finger] of ["thumb", "index", "middle", "ring", "little"].entries()) {
      bone(side + "-" + finger, side + "-hand", (index - 2) * 3, 9, -80, 80);
      rect(
        side + "-" + finger + "-base",
        side + "-" + finger,
        -1.3,
        0,
        2.6,
        index === 0 ? 4 : 6,
        color.skin,
        { rx: 1 },
      );
      bone(side + "-" + finger + "-tip", side + "-" + finger, 0, index === 0 ? 3 : 5, -80, 80);
      rect(
        side + "-" + finger + "-end",
        side + "-" + finger + "-tip",
        -1.3,
        0,
        2.6,
        4,
        color.skin,
        { rx: 1 },
      );
    }
  }
  bone("neck", "torso", 0, -10, -30, 30);
  rect("neck-skin", "neck", -9, -13, 18, 24, color.skin);
  bone("head", "neck", 0, -31, -40, 40, 5);
  ellipse("hair-back", "head", 0, -6, 35, 39, color.hair);
  ellipse("face", "head", 0, 0, 31, 33, color.skin);
  part("hair", "head", "path", {
    d: "M-32 -8 Q-36 -42 0 -39 Q36 -39 32 -8 L18 -23 L9 -14 L0 -22 L-9 -15 L-20 -22 Z",
    fill: color.hair,
  });
  for (const [side, x] of [
    ["left", -12],
    ["right", 12],
  ]) {
    ellipse(side + "-eye-white", "head", x, 0, 7, 8, "#fff4e6");
    ellipse(side + "-eye", "head", x, 1, 3.5, 5, "#222433");
    rect(side + "-brow", "head", x - 7, -13, 14, 2.5, color.hair, { rx: 1 });
    ellipse(side + "-cheek", "head", x * 1.55, 13, 6, 3, "#ef8e91", { opacity: 0.3 });
  }
  part("nose", "head", "path", {
    d: "M0 3 L-3 11 L2 11",
    fill: "none",
    stroke: "#956955",
    "stroke-width": 2,
  });
  part("mouth", "head", "path", {
    d: "M-9 18 Q0 25 9 18",
    fill: "none",
    stroke: "#723e49",
    "stroke-width": 2,
  });
  rect("teeth", "head", -7, 18, 14, 4, "#fff4e6", { opacity: 0, rx: 1 });
  ellipse("tongue", "head", 0, 25, 5, 2, "#e67c91", { opacity: 0 });
  const role = preset.role;
  if (role === "wizard")
    part("hat", "head", "path", {
      d: "M-43 -30 L43 -30 L25 -39 L4 -77 L-24 -39 Z",
      fill: color.coat,
      stroke: color.trim,
      "stroke-width": 3,
    });
  if (role === "astronaut")
    ellipse("helmet", "head", 0, -4, 43, 46, "none", { stroke: color.trim, "stroke-width": 7 });
  if (role === "ninja") {
    rect("headband", "head", -34, -23, 68, 10, color.coat);
    rect("mask", "head", -26, 12, 52, 16, color.coat);
  }
  if (role === "pirate")
    part("hat", "head", "path", {
      d: "M-45 -23 L-33 -48 L-16 -41 L0 -53 L16 -41 L33 -48 L45 -23 Z",
      fill: "#292934",
      stroke: color.trim,
      "stroke-width": 3,
    });
  if (role === "explorer") {
    rect("hat-top", "head", -27, -48, 54, 23, color.trim);
    rect("hat-brim", "head", -42, -30, 84, 7, color.trim);
  }
  if (role === "android") {
    rect("antenna", "head", -2, -59, 4, 22, color.trim);
    ellipse("antenna-tip", "head", 0, -60, 6, 6, color.trim);
    rect("ear-panel", "head", 31, -10, 9, 24, color.coat);
  }
  if (role === "knight") {
    part("helmet", "head", "path", {
      d: "M-35 6 L-35 -29 Q0 -56 35 -29 L35 6 L25 -3 L25 -19 L-25 -19 L-25 -3 Z",
      fill: color.trim,
    });
    rect("visor", "head", -30, -8, 60, 13, color.coat, { opacity: 0.5 });
  }
  if (role === "ranger")
    part("hood", "head", "path", {
      d: "M-39 24 Q-51 -23 0 -58 Q51 -23 39 24 L29 17 Q37 -25 0 -34 Q-37 -25 -29 17 Z",
      fill: color.coat,
    });
  if (role === "scientist")
    for (const [side, x] of [
      ["left", -12],
      ["right", 12],
    ])
      ellipse(side + "-glasses", "head", x, 1, 10, 10, "none", {
        stroke: color.trim,
        "stroke-width": 2,
      });
  if (role === "dragon") {
    part("horns", "head", "path", {
      d: "M-27 -24 L-40 -61 L-14 -35 M27 -24 L40 -61 L14 -35",
      fill: color.trim,
    });
    ellipse("scales", "head", 0, -27, 7, 5, color.coat);
  }
  if (role === "cat")
    part("ears", "head", "path", {
      d: "M-31 -21 L-34 -57 L-9 -35 M31 -21 L34 -57 L9 -35",
      fill: color.hair,
      stroke: color.trim,
      "stroke-width": 3,
    });
  if (role === "pilot") {
    rect("headphone-left", "head", -40, -11, 10, 27, color.trim);
    rect("headphone-right", "head", 30, -11, 10, 27, color.trim);
    part("headband", "head", "path", {
      d: "M-36 -8 Q-43 -58 0 -46 Q43 -58 36 -8",
      fill: "none",
      stroke: color.trim,
      "stroke-width": 5,
    });
  }

  const pose = (bones = {}, parts = {}) => ({ bones, parts });
  const clip = (duration, middle, repeat = false) => ({
    duration,
    repeat,
    frames: [
      { at: 0, pose: pose() },
      { at: 0.5, pose: middle },
      { at: 1, pose: pose() },
    ],
  });
  const smile = {
    mouth: { d: "M-10 17 Q0 31 10 17 Z", fill: "#723e49" },
    teeth: { opacity: 1 },
    tongue: { opacity: 1 },
  };
  const blink = {
    "left-eye-white": { ry: 1 },
    "right-eye-white": { ry: 1 },
    "left-eye": { ry: 0.5 },
    "right-eye": { ry: 0.5 },
  };
  const blush = { "left-cheek": { opacity: 0.9 }, "right-cheek": { opacity: 0.9 } };
  const actions = {
    idle: {
      duration: 5000,
      repeat: true,
      frames: [
        { at: 0, pose: pose() },
        { at: 0.88, pose: pose() },
        { at: 0.92, pose: pose({}, blink) },
        { at: 1, pose: pose() },
      ],
    },
    wave: clip(
      1600,
      pose(
        {
          "right-arm": { rotate: -140 },
          "right-forearm": { rotate: -25 },
          "right-hand": { rotate: 30 },
          head: { rotate: -8 },
        },
        smile,
      ),
    ),
    happy: clip(
      1200,
      pose({ root: { y: -15 }, "left-arm": { rotate: 140 }, "right-arm": { rotate: -140 } }, smile),
    ),
    dance: clip(
      1800,
      pose(
        {
          root: { rotate: 12, x: 8 },
          "left-arm": { rotate: 75 },
          "right-arm": { rotate: -70 },
          "left-thigh": { rotate: 20 },
          "right-thigh": { rotate: -20 },
        },
        smile,
      ),
    ),
    shy: clip(
      2200,
      pose(
        { head: { rotate: 15 }, "left-forearm": { rotate: -60 }, "right-forearm": { rotate: 60 } },
        blush,
      ),
    ),
    look: clip(
      1600,
      pose(
        { head: { rotate: -18 }, torso: { rotate: -8 } },
        { "left-eye": { cx: -15 }, "right-eye": { cx: 9 } },
      ),
    ),
    rest: clip(4000, pose({ head: { rotate: 20 }, torso: { rotate: 5 } }, blink), true),
    thinking: clip(
      2000,
      pose({
        head: { rotate: -12 },
        "right-arm": { rotate: -45 },
        "right-forearm": { rotate: -130 },
      }),
      true,
    ),
    talking: clip(
      500,
      pose(
        {},
        {
          mouth: { d: "M-7 16 Q0 13 7 16 Q9 29 0 29 Q-9 29 -7 16 Z", fill: "#723e49" },
          tongue: { opacity: 1 },
        },
      ),
      true,
    ),
  };
  return readSkin({
    version: 1,
    id: preset.id,
    name: preset.name,
    width: 200,
    height: 260,
    credit: {
      author: "Harikrishna Nair (hkgonebad)",
      license: "MIT",
      source: "Original procedural artwork in @hkgonebad/pet",
    },
    bones,
    parts,
    actions,
    expressions: {
      neutral: pose(),
      smile: pose({}, smile),
      blush: pose({}, blush),
      blink: pose({}, blink),
      surprised: pose(
        {},
        { mouth: { d: "M-5 19 A5 7 0 1 0 5 19 A5 7 0 1 0 -5 19", fill: "#723e49" } },
      ),
    },
    outfits: {
      coat: pose(
        {},
        {
          coat: { opacity: 1 },
          "left-sleeve": { fill: color.coat },
          "right-sleeve": { fill: color.coat },
          "left-cuff": { fill: color.coat },
          "right-cuff": { fill: color.coat },
        },
      ),
      casual: pose(
        {},
        {
          coat: { opacity: 0 },
          "left-sleeve": { fill: "#343642" },
          "right-sleeve": { fill: "#343642" },
          "left-cuff": { fill: "#343642" },
          "right-cuff": { fill: "#343642" },
        },
      ),
    },
  });
}
