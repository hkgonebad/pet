import { makeSkin } from "./presets.js";
import { checkId, readSkin } from "./skin.js";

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
const effects = {
  spark: {
    shape: "path",
    attrs: { d: "M0 -19L5 -5L18 0L5 5L0 19L-5 5L-18 0L-5 -5Z", fill: "#ffe89a" },
  },
  bolt: {
    shape: "path",
    attrs: {
      d: "M-2 -23H12L3 -6H14L-11 23L-4 3H-14Z",
      fill: "#ffd453",
      stroke: "#fff4cd",
      "stroke-width": 1.5,
    },
  },
  pulse: {
    shape: "circle",
    attrs: { cx: 0, cy: 0, r: 16, stroke: "#8ff4e1", "stroke-width": 4, fill: "none" },
  },
};
// Each effect is a normal joint, so the same pose and removal tools work on it.
export function addEffect(value, parent, move, frame, effect) {
  const skin = readSkin(value);
  if (typeof effect !== "string" || !Object.hasOwn(effects, effect))
    throw new TypeError("Choose a known effect.");
  checkId(parent);
  checkId(move);
  const frames = Object.hasOwn(skin.actions, move) && skin.actions[move].frames;
  if (!Number.isInteger(frame) || !frames?.[frame])
    throw new TypeError("Choose an existing frame.");
  let id = effect,
    i = 1;
  while (skin.bones.some((b) => b.id === id) || skin.parts.some((p) => p.id === id))
    id = effect + "-" + ++i;
  const { shape, attrs } = effects[effect];
  skin.bones.push({
    id,
    parent,
    x: 0,
    y: 0,
    min: -180,
    max: 180,
    travel: Math.min(512, Math.max(skin.width, skin.height)),
  });
  skin.parts.push({ id, bone: id, shape, attrs: { ...attrs, opacity: 0 } });
  frames[frame].pose.parts[id] = { opacity: 1 };
  return readSkin(skin);
}
export function countFields(value) {
  if (value === null || typeof value !== "object") return 1;
  return Object.values(value).reduce((sum, v) => sum + countFields(v), 0);
}
function chooseSignature(skin, name) {
  const previous = skin.nature?.signature;
  const rules = skin.behavior;
  skin.nature = {
    mood: rules.idleMood,
    traits: "",
    source: skin.credit.source.slice(0, 500),
    ...skin.nature,
    signature: name,
  };
  rules.events["task.done"] = name;
  if (rules.idleAction === previous) rules.idleAction = name;
  if (previous && previous !== name) {
    if (rules.idleActions.some((item) => item.action === name))
      rules.idleActions = rules.idleActions.filter((item) => item.action !== previous);
    else for (const item of rules.idleActions) if (item.action === previous) item.action = name;
  }
}

// Update the clip and its behavior timing together, without changing the caller's skin.
export function saveMove(value, name, clip, { replace = false, signature = false } = {}) {
  if (typeof replace !== "boolean" || typeof signature !== "boolean")
    throw new TypeError("Move options must be true or false.");
  checkId(name);
  if (!clip || !Number.isInteger(clip.duration))
    throw new TypeError("Use a move with a length in whole milliseconds.");
  const skin = readSkin(value?.behavior === undefined ? { ...value, behavior: {} } : value);
  if (!replace && Object.hasOwn(skin.actions, name))
    throw new TypeError("That move already exists.");
  skin.actions[name] = clip;
  const rules = skin.behavior;
  const existing = Object.hasOwn(rules.actions, name) ? rules.actions[name] : {};
  rules.actions[name] = { mood: rules.idleMood, ...existing, durationMs: clip.duration };
  if (signature) chooseSignature(skin, name);
  return readSkin(skin);
}
export function setSignature(value, name) {
  checkId(name);
  if (!Object.hasOwn(value.actions, name)) throw new TypeError("Choose an existing move.");
  return saveMove(value, name, value.actions[name], { replace: true, signature: true });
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
  moves,
  extraSheets = [],
  duration = 1000,
  pixelated = true,
}) {
  if (!Array.isArray(extraSheets) || extraSheets.length > 7)
    throw new TypeError("Use up to eight sprite sheets.");
  if (
    moves !== undefined &&
    (!moves ||
      typeof moves !== "object" ||
      Array.isArray(moves) ||
      Object.keys(moves).length > 120 ||
      (frames !== undefined && Object.hasOwn(moves, "idle")))
  )
    throw new TypeError("Use a map of up to 120 moves. Set idle frames only once.");
  if (frames !== undefined && !Array.isArray(frames))
    throw new TypeError("Use an array of sprite frames.");
  const sheets = [{ href, columns, rows }, ...extraSheets];
  const parts = sheets.map(({ href, columns, rows }, index) => ({
    id: index ? "picture-" + index : "picture",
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
      frame: 0,
      opacity: index ? 0 : 1,
      pixelated: pixelated ? 1 : 0,
    },
  }));
  const skin = imageSkin(name, width, height, parts);
  const idle =
    frames ?? (moves ? [0] : Array.from({ length: Math.min(columns * rows, 119) }, (_, i) => i));
  skin.actions = {};
  for (const [action, value] of Object.entries({ idle, ...moves })) {
    checkId(action);
    const spec =
      typeof value === "number"
        ? { frames: [value] }
        : Array.isArray(value)
          ? { frames: value }
          : value;
    if (
      !spec ||
      !Array.isArray(spec.frames) ||
      !spec.frames.length ||
      spec.frames.length > 119 ||
      Object.keys(spec).some((k) => !["frames", "sheet", "duration", "repeat"].includes(k))
    )
      throw new TypeError("Use 1 to 119 sprite frames per move.");
    const {
      sheet = 0,
      frames: sequence,
      repeat = ["idle", "talking", "thinking"].includes(action),
    } = spec;
    if (!Number.isInteger(sheet) || !parts[sheet]) throw new TypeError("Unknown sprite sheet.");
    if (Array.from(sequence).some((frame) => !Number.isInteger(frame)))
      throw new TypeError("Use whole numbers for sprite frames.");
    // A move uses one sheet throughout. Other sheets stay hidden, even between frames.
    const pose = (frame) => ({
      parts: Object.fromEntries(
        parts.map(({ id }, i) => [
          id,
          parts.length === 1 ? { frame } : i === sheet ? { frame, opacity: 1 } : { opacity: 0 },
        ]),
      ),
    });
    skin.actions[action] = {
      duration: spec.duration ?? duration,
      repeat,
      frames: [...sequence, repeat ? sequence[0] : sequence.at(-1)].map((frame, i) => ({
        at: i / sequence.length,
        pose: pose(frame),
      })),
    };
    if (action === "idle")
      for (const part of skin.parts)
        Object.assign(part.attrs, skin.actions.idle.frames[0].pose.parts[part.id]);
  }
  if (moves) {
    const rules = readSkin({ ...skin, behavior: {} }).behavior;
    for (const [id, clip] of Object.entries(skin.actions))
      rules.actions[id] = {
        mood: rules.actions[id]?.mood ?? rules.idleMood,
        durationMs: clip.duration,
      };
    skin.behavior = rules;
  }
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
