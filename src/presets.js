import { applyProfile } from "./profiles.js";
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
  const { role, palette } = preset;
  const path = (id, joint, d, fill, attrs = {}) => part(id, joint, "path", { d, fill, ...attrs });
  const dark = "#222539";
  const light = "#fff2ce";
  const heavy = ["knight", "astronaut", "android"].includes(role);
  const small = ["dragon", "cat"].includes(role);
  const leg = small ? 17 : heavy ? 23 : [24, 26, 22, 25][palette];
  const hair = [
    "M-34 3Q-43 -30 -15 -39Q11 -48 36 -24L32 -2L21 -20Q10 -8 -14 -8L-7 -16Q-20 -9 -25 -15Z",
    "M-34 7Q-43 -20 -26 -31Q-17 -51 -1 -40Q21 -53 30 -30Q47 -23 33 4L23 -14Q13 -6 5 -16Q-6 -6 -17 -16L-23 -10Z",
    "M-34 0L-38 -28L-26 -25L-24 -44L-8 -38L16 -51L13 -41L37 -35L30 -27L39 -15L30 3L20 -17L3 -10L8 -20L-17 -12L-23 -19Z",
    "M-34 6C-48 -44 -8 -50 9 -36Q37 -45 33 5L20 -18L7 -26Q0 -11 -22 -9L-25 -17Z",
  ][palette];
  bone("root", null, 100, 164, -30, 30, 30);
  bone("hips", "root", 0, 0, -35, 35);
  if (role === "dragon")
    path(
      "wings",
      "root",
      "M0 -26Q-45 -86 -75 -73Q-56 -49 -71 -12Q-39 -27 -24 4L0 -9L24 4Q39 -27 71 -12Q56 -49 75 -73Q45 -86 0 -26Z",
      color.coat,
      { stroke: color.trim, "stroke-width": 3 },
    );
  if (role === "cat")
    path("tail", "root", "M15 25Q56 43 62 6T49 -25", "none", {
      stroke: color.hair,
      "stroke-width": 13,
    });
  if (role === "ranger" || role === "knight")
    path(
      "cape",
      "root",
      "M-24 -58Q-34 -16 -60 28Q-13 48 49 26L21 -59Z",
      role === "knight" ? "#a23c46" : color.coat,
    );
  if (role === "astronaut" || role === "explorer")
    rect("pack", "root", -40, -58, 80, 59, dark, { rx: 14 });
  rect("waist", "hips", -22, -8, 44, 22, color.coat);
  for (const [side, x] of [
    ["left", -13],
    ["right", 13],
  ]) {
    bone(side + "-thigh", "hips", x, 10, -80, 80);
    rect(side + "-pants", side + "-thigh", -11, -4, 22, leg + 10, dark, { rx: 7 });
    bone(side + "-shin", side + "-thigh", 0, leg, -80, 80);
    rect(side + "-leg", side + "-shin", -10, -3, 20, leg + 8, dark, { rx: 5 });
    rect(side + "-boot", side + "-shin", -11, leg - 11, 22, 7, color.trim);
    bone(side + "-foot", side + "-shin", 0, leg - 2, -35, 35);
    rect(
      side + "-shoe",
      side + "-foot",
      x < 0 ? -17 : -10,
      -5,
      27,
      16,
      heavy ? color.trim : "#433240",
      { rx: 7 },
    );
  }
  bone("torso", "root", 0, -52, -35, 35, 5);
  rect("shirt", "torso", -25, -5, 50, 60, "#343642");
  part("coat", "torso", "path", {
    d: "M-27 -8 L-10 -12 L0 7 L10 -12 L27 -8 L32 67 L6 64 L0 26 L-6 64 L-32 67 Z",
    fill: color.coat,
    opacity: 1,
  });
  rect("badge", "torso", 10, 5, 8, 10, color.trim);
  if (heavy) {
    rect("chest", "torso", -30, -8, 60, 52, color.trim, { rx: 13 });
    rect("inset", "torso", -20, 7, 40, 24, dark, { rx: 7 });
    path("pulse", "torso", "M-15 20H-7L-3 13L4 25L8 19H15", "none", {
      stroke: "#83efd8",
      "stroke-width": 3,
    });
  } else {
    path("collar", "torso", "M-24 -8L-9 -12L0 4L9 -12L24 -8L12 14L0 7L-12 14Z", color.trim);
    rect("sash", "torso", -27, 33, 54, 9, dark);
    rect("buckle", "torso", -6, 31, 12, 12, color.trim);
    if (role === "wizard")
      path("robe", "torso", "M-24 42L-37 80Q-12 89 0 73Q14 87 37 80L24 42Z", color.coat, {
        stroke: color.trim,
        "stroke-width": 2,
      });
    if (role === "pirate" || role === "explorer")
      path("strap", "torso", "M-21 -7L25 33", "none", { stroke: "#674335", "stroke-width": 8 });
    if (role === "scientist")
      path("lapel", "torso", "M-24 -7L-8 -9L0 24L8 -9L24 -7L29 63H7L0 37L-7 63H-29Z", light);
    if (role === "pilot" || role === "ninja")
      path("scarf", "torso", "M-24 -6L24 -6L15 9L-4 11L-24 2L-59 18L-53 7L-64 2Z", "#e55e4b");
  }
  for (const [side, x] of [
    ["left", -29],
    ["right", 29],
  ]) {
    bone(side + "-arm", "torso", x, 0);
    const sleeve = heavy || role === "wizard" ? 13 : 10;
    rect(side + "-sleeve", side + "-arm", -sleeve, -6, sleeve * 2, 36, color.coat, { rx: 9 });
    if (heavy) rect(side + "-armor", side + "-arm", -15, -8, 30, 18, color.trim, { rx: 8 });
    bone(side + "-forearm", side + "-arm", 0, 26);
    rect(side + "-cuff", side + "-forearm", -sleeve, -3, sleeve * 2, 25, color.coat, { rx: 6 });
    rect(side + "-band", side + "-forearm", -sleeve, 14, sleeve * 2, 8, color.trim);
    bone(side + "-hand", side + "-forearm", 0, 20, -90, 90);
    ellipse(side + "-palm", side + "-hand", 0, 6, 9, 10, color.skin);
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
  const size = small ? 1.28 : heavy ? 1.02 : [1.08, 1.13, 1.04, 1.12][palette];
  Object.assign(bones.at(-1), { scaleX: size, scaleY: size });
  const fur = role === "cat" ? color.hair : role === "android" ? dark : color.coat;
  ellipse("hair-back", "head", 0, -5, 36, 37, small ? fur : color.hair);
  if (!small && !heavy && palette === 3) {
    ellipse("bun", "head", 25, -29, 17, 17, color.hair);
    ellipse("tie", "head", 27, -20, 12, 4, color.trim);
  }
  ellipse(
    "face",
    "head",
    0,
    0,
    small ? 36 : 33,
    [31, 32, 30, 31][palette],
    small || role === "android" ? fur : color.skin,
  );
  if (small) ellipse("snout", "head", 0, 14, 18, 13, light);
  part("hair", "head", "path", {
    d: hair,
    fill: small ? fur : color.hair,
  });
  for (const [side, x] of [
    ["left", -12],
    ["right", 12],
  ]) {
    ellipse(
      side + "-eye-white",
      "head",
      x,
      0,
      7,
      [8, 9, 6, 8][palette],
      role === "android" ? "#7ce5ed" : "#fff4e6",
    );
    ellipse(side + "-eye", "head", x, 1, small ? 2.6 : 4.4, [6, 7, 5, 6][palette], dark);
    rect(
      side + "-brow",
      "head",
      x - 7,
      -13 + (x > 0 && palette === 2 ? -2 : 0),
      14,
      [3, 2, 4, 3][palette],
      role === "android" ? color.trim : color.hair,
      { rx: 1 },
    );
    ellipse(side + "-cheek", "head", x * 1.55, 13, 6, 3, "#ef8e91", { opacity: 0.3 });
  }
  part("nose", "head", "path", {
    d: small ? "M-5 7H5L0 12Z" : "M-2 9Q0 12 3 9",
    fill: small ? dark : "none",
    stroke: small ? dark : "#956955",
    "stroke-width": 2,
  });
  part("mouth", "head", "path", {
    d: ["M-9 18 Q0 25 9 18", "M-7 17 Q0 29 7 17Z", "M-8 20Q4 22 9 16", "M-5 19 Q0 16 6 19"][
      palette
    ],
    fill: "none",
    stroke: "#723e49",
    "stroke-width": 2,
  });
  rect("teeth", "head", -7, 18, 14, 4, "#fff4e6", { opacity: 0, rx: 1 });
  ellipse("tongue", "head", 0, 25, 5, 2, "#e67c91", { opacity: 0 });
  if (role === "wizard") {
    ellipse("aura", "right-hand", 0, 30, 16, 16, color.trim, { opacity: 0 });
    ellipse("orb", "right-hand", 0, 30, 9, 9, "#fffbdd", { opacity: 0 });
    path(
      "rays",
      "right-hand",
      "M0 6V12M0 48V54M-24 30H-18M18 30H24M-17 13L-12 18M12 42L17 47M-17 47L-12 42M12 18L17 13",
      "none",
      { stroke: light, "stroke-width": 2.5, opacity: 0 },
    );
    part("hat", "head", "path", {
      d: "M-46 -19Q-44 -25 -29 -28Q-12 -66 21 -52L12 -46L29 -28Q42 -27 47 -20Q3 -12 -46 -19Z",
      fill: color.coat,
      stroke: color.trim,
      "stroke-width": 3,
    });
    path("moon", "head", "M-3 -44Q-12 -31 7 -32Q-10 -21 -13 -36Z", light);
  }
  if (role === "astronaut") {
    ellipse("helmet", "head", 0, -4, 43, 46, "none", { stroke: color.trim, "stroke-width": 7 });
    path("reflection", "head", "M-33 -13Q-30 -29 -16 -34", "none", {
      stroke: light,
      "stroke-width": 5,
    });
  }
  if (role === "pirate") {
    path("patch-band", "head", "M-33 -14L10 5L32 -8", "none", { stroke: dark, "stroke-width": 3 });
    ellipse("patch", "head", 12, 1, 11, 10, dark);
    ellipse("gold-ring", "head", -31, 16, 5, 8, "none", { stroke: color.trim, "stroke-width": 3 });
  }
  if (role === "cat")
    path("whiskers", "head", "M-14 11L-39 7M-14 15L-39 19M14 11L39 7M14 15L39 19", "none", {
      stroke: light,
      "stroke-width": 1.8,
    });
  if (role === "ninja") {
    rect("headband", "head", -34, -23, 68, 10, color.coat);
    path("mask", "head", "M-33 3Q0 12 33 3L27 22Q0 46 -27 22Z", dark);
    path("fold", "head", "M-25 13Q0 23 23 13", "none", { stroke: color.coat, "stroke-width": 3 });
  }
  if (role === "pirate")
    part("hat", "head", "path", {
      d: "M-45 -23 L-33 -48 L-16 -41 L0 -53 L16 -41 L33 -48 L45 -23 Z",
      fill: "#292934",
      stroke: color.trim,
      "stroke-width": 3,
    });
  if (role === "explorer") {
    path(
      "hat-top",
      "head",
      "M-30 -23L-24 -46Q-21 -54 -7 -48L4 -46Q21 -53 23 -44L30 -23Z",
      color.trim,
    );
    rect("hat-band", "head", -26, -35, 52, 8, "#704130");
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
    path("guard", "head", "M-36 0L-21 9H21L36 0L32 22L0 39L-32 22Z", color.trim);
    path("slots", "head", "M-12 14V23M0 14V29M12 14V23", "none", {
      stroke: dark,
      "stroke-width": 4,
    });
    path("plume", "head", "M-7 -38Q-16 -65 -43 -42Q-27 -44 -21 -28L5 -33L5 -46Z", "#cc4959");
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
    path(
      "scales",
      "head",
      "M-6 -23L0 -31L6 -23L0 -15ZM-17 -28L-13 -23L-17 -18L-21 -23ZM17 -28L13 -23L17 -18L21 -23Z",
      color.trim,
    );
    path("fangs", "head", "M-11 16L-7 24L-4 18M11 16L7 24L4 18", "#fffefa");
  }
  if (role === "cat")
    part("ears", "head", "path", {
      d: "M-31 -21 L-34 -57 L-9 -35 M31 -21 L34 -57 L9 -35",
      fill: color.hair,
      stroke: color.trim,
      "stroke-width": 3,
    });
  if (role === "ranger")
    path("feather", "head", "M-23 -22Q-51 -31 -48 -56Q-23 -54 -23 -22Z", color.trim);
  if (role === "pilot") {
    rect("goggles", "head", -32, -29, 64, 16, dark, { rx: 8 });
    for (const side of [-1, 1])
      ellipse("lens" + (side < 0 ? "-left" : "-right"), "head", side * 15, -21, 12, 9, "#78b4c9", {
        stroke: color.trim,
        "stroke-width": 3,
      });
    rect("headphone-left", "head", -40, -11, 10, 27, color.trim);
    rect("headphone-right", "head", 30, -11, 10, 27, color.trim);
    part("headband", "head", "path", {
      d: "M-36 -8 Q-43 -58 0 -46 Q43 -58 36 -8",
      fill: "none",
      stroke: color.trim,
      "stroke-width": 5,
    });
  }

  if (role === "scientist") {
    path("bulb", "right-hand", "M-5 18H5V23A11 11 0 1 1 -5 23Z", "#ffdf71", {
      opacity: 0,
      stroke: light,
      "stroke-width": 2,
    });
    path("idea", "right-hand", "M0 48V55M-16 32H-23M16 32H23M-12 43L-17 48M12 43L17 48", "none", {
      stroke: light,
      "stroke-width": 3,
      opacity: 0,
    });
  }
  if (role === "pirate" || role === "explorer") {
    path("chart", "left-hand", "M-17 9L-7 13L6 9L17 13V39L7 35L-6 39L-17 35Z", light, {
      opacity: 0,
    });
    path("route", "left-hand", "M-10 25Q-5 31 0 24L6 21M3 17L11 25M11 17L3 25", "none", {
      stroke: "#be6142",
      "stroke-width": 2,
      opacity: 0,
    });
  }
  if (role === "ranger") {
    path("bow", "left-hand", "M-32 6Q0 51 32 6L0 -10Z", "none", {
      stroke: color.trim,
      "stroke-width": 3,
      opacity: 0,
    });
    path("arrow", "left-hand", "M0 -12V50M-5 42L0 52L5 42", "none", {
      stroke: light,
      "stroke-width": 2,
      opacity: 0,
    });
  }
  if (role === "knight")
    path("shield", "left-hand", "M-19 0L0 -7L19 0V17Q14 33 0 39Q-14 33 -19 17Z", color.coat, {
      stroke: color.trim,
      "stroke-width": 4,
    });
  if (role === "pilot")
    path("plane", "right-hand", "M-20 18L0 43L20 18L0 25Z", light, { opacity: 0 });
  const pose = (bones = {}, parts = {}) => ({ bones, parts });
  const clip = (duration, middle, repeat = false) => ({
    duration,
    repeat,
    smooth: true,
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
      smooth: true,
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
  return readSkin(
    applyProfile(
      {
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
      },
      preset,
      clip,
    ),
  );
}
