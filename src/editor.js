import { makeSkin } from "./presets.js";
import { readSkin } from "./skin.js";

/** Build a closed outline. Mirror every point, not just the toe or tip. */
export function polygonPath(points, mirrorX = false) {
  if (
    typeof mirrorX !== "boolean" ||
    !Array.isArray(points) ||
    points.length < 3 ||
    points.length > 256 ||
    Array.from(points).some(
      (point) =>
        !Array.isArray(point) ||
        point.length !== 2 ||
        ![point[0], point[1]].every(
          (n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 4096,
        ),
    )
  )
    throw new TypeError("Use 3 to 256 points within -4096 to 4096 and a boolean mirror flag.");
  return points.map(([x, y], i) => `${i ? "L" : "M"}${mirrorX ? -x : x} ${y}`).join(" ") + " Z";
}

export function blankSkin() {
  const skin = makeSkin("moon-explorer");
  skin.id = "my-pet";
  skin.name = "My pet";
  skin.credit = {
    author: "You",
    license: "Set your artwork license",
    source: "Custom skin built with pet",
  };
  skin.parts = skin.parts.filter((p) => !p.id.startsWith("hat-"));
  return readSkin(skin);
}
export function removeJoint(value, id) {
  const skin = structuredClone(value);
  if (skin.bones[0].id === id)
    throw new TypeError("Keep the root body. Remove its child parts instead.");
  if (!skin.bones.some((b) => b.id === id)) throw new TypeError("Unknown body part.");
  const removed = new Set([id]);
  for (const bone of skin.bones) if (removed.has(bone.parent)) removed.add(bone.id);
  const parts = new Set(skin.parts.filter((p) => removed.has(p.bone)).map((p) => p.id));
  skin.bones = skin.bones.filter((b) => !removed.has(b.id));
  skin.parts = skin.parts.filter((p) => !parts.has(p.id));
  const roles = skin.bodyRoles;
  if (roles) {
    for (const name of ["root", "head", "torso"]) if (removed.has(roles[name])) delete roles[name];
    for (const name of ["hands", "feet", "tail"])
      if (roles[name]) roles[name] = roles[name].filter((id) => !removed.has(id));
    if (roles.eyes) roles.eyes = roles.eyes.filter((id) => !parts.has(id));
  }
  for (const pose of [
    ...Object.values(skin.expressions),
    ...Object.values(skin.outfits),
    ...Object.values(skin.actions).flatMap((a) => a.frames.map((f) => f.pose)),
  ]) {
    for (const id of removed) delete pose.bones?.[id];
    for (const id of parts) delete pose.parts?.[id];
  }
  return readSkin(skin);
}
export function addJoint(value, parent, id, shape = "ellipse") {
  const skin = structuredClone(value);
  skin.bones.push({ id, parent, x: 25, y: 10, min: -150, max: 150, travel: 30 });
  const attrs =
    shape === "rect"
      ? { x: -8, y: 0, width: 16, height: 40, rx: 4, fill: "#cf987a" }
      : { cx: 0, cy: 15, rx: 9, ry: 20, fill: "#cf987a" };
  skin.parts.push({ id: `${id}-shape`, bone: id, shape, attrs });
  return readSkin(skin);
}
export function countFields(value) {
  if (value === null || typeof value !== "object") return 1;
  return Object.values(value).reduce((sum, v) => sum + countFields(v), 0);
}
/** Turn a flat image into a frame-based pet. Each cell is a complete pose. */
export function spriteSkin({
  name = "My sprite",
  href,
  width = 128,
  height = 128,
  columns = 1,
  rows = 1,
  frames,
  duration = 1000,
  pixelated = true,
}) {
  const sequence = frames ?? Array.from({ length: Math.min(columns * rows, 119) }, (_, i) => i);
  if (!Array.isArray(sequence) || !sequence.length || sequence.length > 119)
    throw new TypeError("Use 1 to 119 sprite frames.");
  const skin = imageSkin(name, width, height, [
    {
      id: "picture",
      bone: "body",
      shape: "sprite",
      attrs: {
        href,
        x: 0,
        y: 0,
        width,
        height,
        columns,
        rows,
        frame: sequence[0],
        pixelated: pixelated ? 1 : 0,
      },
    },
  ]);
  const clip = {
    duration,
    repeat: true,
    frames: [...sequence, sequence[0]].map((frame, i) => ({
      at: i / sequence.length,
      pose: { parts: { picture: { frame } } },
    })),
  };
  skin.actions = { idle: clip };
  return readSkin(skin);
}
export function imageSkin(name, width, height, parts, bones) {
  const root = bones?.[0]?.id || "body";
  const rootBone = bones?.[0] || { min: -30, max: 30, travel: 20 };
  const shift = (n) => Math.max(-(rootBone.travel || 0), Math.min(rootBone.travel || 0, n));
  const turn = (n) => Math.max(rootBone.min, Math.min(rootBone.max, n));
  const clip = (middle, duration = 1800, repeat = false) => ({
    duration,
    repeat,
    frames: [
      { at: 0, pose: {} },
      { at: 0.5, pose: { bones: { [root]: middle } } },
      { at: 1, pose: {} },
    ],
  });
  return readSkin({
    version: 1,
    id: "my-upload",
    name: name.slice(0, 80),
    width,
    height,
    credit: {
      author: "User upload",
      license: "User-supplied artwork; choose its license",
      source: "User-supplied art",
    },
    bones: bones || [{ id: "body", parent: null, x: 0, y: 0, min: -30, max: 30, travel: 20 }],
    parts,
    actions: {
      idle: clip({ y: shift(-3) }, 3000, true),
      wave: clip({ rotate: turn(12) }),
      happy: clip({ y: shift(-16) }, 900),
      dance: clip({ x: shift(10), rotate: turn(-15) }, 1600, true),
      shy: clip({ rotate: turn(-8), scaleX: 0.95, scaleY: 0.95 }, 2200),
      look: clip({ rotate: turn(7), x: shift(4) }),
      rest: clip({ scaleY: 0.97 }, 5000, true),
    },
    expressions: {},
    outfits: {},
  });
}
