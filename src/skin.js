import { readBehavior } from "./settings.js";
import { readWorldRules } from "./world.js";

const ID = /^[a-z][a-z0-9_-]{0,63}$/i;
const number = (v, min, max) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const record = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const fail = (text) => {
  throw new TypeError(text);
};
const keys = (v, allowed) => {
  if (!record(v) || Object.keys(v).some((k) => !allowed.includes(k)))
    fail("Unknown or invalid skin field.");
};
export const checkId = (v) => {
  if (typeof v !== "string" || !ID.test(v) || ["constructor", "prototype", "__proto__"].includes(v))
    fail("Use a short plain name for each part.");
};
const attrs = {
  sprite: ["href", "x", "y", "width", "height", "columns", "rows", "frame", "pixelated", "opacity"],
  rect: ["x", "y", "width", "height", "rx", "fill", "stroke", "stroke-width", "opacity"],
  circle: ["cx", "cy", "r", "fill", "stroke", "stroke-width", "opacity"],
  ellipse: ["cx", "cy", "rx", "ry", "fill", "stroke", "stroke-width", "opacity"],
  path: ["d", "fill", "stroke", "stroke-width", "opacity"],
  image: ["href", "x", "y", "width", "height", "opacity"],
};
export function readPartAttrs(shape, value) {
  if (!Object.hasOwn(attrs, shape)) fail("Unsupported drawing shape.");
  keys(value, attrs[shape]);
  for (const [key, v] of Object.entries(value)) {
    if (key === "fill" || key === "stroke") {
      if (
        typeof v !== "string" ||
        !/^(#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|none|currentColor)$/i.test(v)
      )
        fail("Use a hex color, none, or currentColor.");
    } else if (key === "href") {
      const local =
        typeof v === "string" &&
        v.length <= 900000 &&
        /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
      if (!local && (typeof v !== "string" || v.length > 2048 || !/^(\/(?!\/)|https:\/\/)/.test(v)))
        fail("Use a root path, HTTPS URL, or embedded PNG, JPEG or WebP image.");
    } else if (["columns", "rows", "frame", "pixelated"].includes(key)) {
      if (
        !Number.isInteger(v) ||
        !number(
          v,
          key === "columns" || key === "rows" ? 1 : 0,
          key === "pixelated" ? 1 : key === "frame" ? 4095 : 64,
        )
      )
        fail("Invalid sprite grid or frame.");
    } else if (key === "d") {
      if (
        typeof v !== "string" ||
        v.length > 8192 ||
        !/^[MmLlHhVvCcSsQqTtAaZz0-9., eE+-]+$/.test(v)
      )
        fail("Invalid SVG path.");
    } else if (!number(v, key === "opacity" ? 0 : -4096, key === "opacity" ? 1 : 4096))
      fail("Invalid drawing number.");
    if (["width", "height", "rx", "ry", "r", "stroke-width"].includes(key) && v < 0)
      fail("Drawing sizes cannot be negative.");
  }
  return { ...value };
}
export function readPose(skin, value) {
  keys(value, ["bones", "parts"]);
  const result = { bones: {}, parts: {} };
  if (value.bones !== undefined) {
    if (!record(value.bones)) fail("Pose bones must be an object.");
    for (const [name, pose] of Object.entries(value.bones)) {
      const bone = skin.bones.find((b) => b.id === name);
      if (!bone) fail("Unknown bone: " + name);
      keys(pose, ["rotate", "x", "y", "scaleX", "scaleY"]);
      for (const [key, v] of Object.entries(pose)) {
        if (!number(v, -4096, 4096)) fail("Invalid joint value.");
        if (key === "rotate" && (v < bone.min || v > bone.max))
          fail("Joint angle is outside its limits: " + name);
        if ((key === "scaleX" || key === "scaleY") && !number(v, 0.1, 4))
          fail("Body size must be 0.1 to 4.");
        if ((key === "x" || key === "y") && Math.abs(v) > (bone.travel ?? 0))
          fail("Joint shift is outside its travel limit.");
      }
      result.bones[name] = { ...pose };
    }
  }
  if (value.parts !== undefined) {
    if (!record(value.parts)) fail("Pose parts must be an object.");
    for (const [name, part] of Object.entries(value.parts)) {
      const base = skin.parts.find((p) => p.id === name);
      if (!base) fail("Unknown face or drawing part: " + name);
      result.parts[name] = readPartAttrs(base.shape, part);
      if (base.shape === "sprite") {
        if (
          ["href", "width", "height", "columns", "rows", "pixelated"].some(
            (k) => Object.hasOwn(part, k) && part[k] !== base.attrs[k],
          )
        )
          fail("Change sprite image and grid in its base settings, not a pose.");
        if (part.frame !== undefined && part.frame >= base.attrs.columns * base.attrs.rows)
          fail("Sprite frame is outside its grid.");
      }
    }
  }
  return result;
}
export function readSkin(value) {
  if (!record(value)) fail("A skin must be a JSON object.");
  // Validate a plain JSON copy: skins are data, never executable JS or raw SVG.
  const json = JSON.stringify(value);
  if (new TextEncoder().encode(json).length > 1048576) fail("Skin is larger than 1 MB.");
  const skin = JSON.parse(json);
  keys(skin, [
    "version",
    "id",
    "name",
    "credit",
    "width",
    "height",
    "bones",
    "parts",
    "actions",
    "expressions",
    "outfits",
    "behavior",
    "nature",
    "world",
    "bodyRoles",
  ]);
  if (skin.version !== 1) fail("Unsupported skin version.");
  checkId(skin.id);
  if (typeof skin.name !== "string" || !skin.name.trim() || skin.name.length > 80)
    fail("Skin name is required.");
  keys(skin.credit, ["author", "license", "source"]);
  for (const key of ["author", "license", "source"])
    if (typeof skin.credit[key] !== "string" || !skin.credit[key] || skin.credit[key].length > 2048)
      fail("Skin credit needs author, license and source.");
  if (!number(skin.width, 1, 4096) || !number(skin.height, 1, 4096))
    fail("Invalid skin canvas size.");
  if (!Array.isArray(skin.bones) || !skin.bones.length || skin.bones.length > 128)
    fail("Use 1 to 128 bones.");
  const boneIds = new Set();
  for (const bone of skin.bones) {
    keys(bone, ["id", "parent", "x", "y", "min", "max", "travel", "scaleX", "scaleY"]);
    checkId(bone.id);
    if (boneIds.has(bone.id) || (bone.parent !== null && !boneIds.has(bone.parent)))
      fail("Bones need unique names; parents must come before children.");
    if (
      ![bone.x, bone.y, bone.min, bone.max].every((n) => number(n, -4096, 4096)) ||
      bone.min > 0 ||
      bone.max < 0 ||
      bone.min > bone.max
    )
      fail("Invalid bone limits or position.");
    if (bone.travel !== undefined && !number(bone.travel, 0, 512)) fail("Invalid bone travel.");
    for (const key of ["scaleX", "scaleY"])
      if (bone[key] !== undefined && !number(bone[key], 0.1, 4))
        fail("Body size must be 0.1 to 4.");
    boneIds.add(bone.id);
  }
  if (!Array.isArray(skin.parts) || !skin.parts.length || skin.parts.length > 512)
    fail("Use 1 to 512 drawing parts.");
  const partIds = new Set();
  for (const part of skin.parts) {
    keys(part, ["id", "bone", "shape", "attrs"]);
    checkId(part.id);
    if (partIds.has(part.id) || !boneIds.has(part.bone)) fail("Invalid part name or parent bone.");
    part.attrs = { opacity: 1, ...readPartAttrs(part.shape, part.attrs) };
    if (
      part.shape === "sprite" &&
      (!["href", "width", "height", "columns", "rows", "frame"].every((k) =>
        Object.hasOwn(part.attrs, k),
      ) ||
        part.attrs.width <= 0 ||
        part.attrs.height <= 0 ||
        part.attrs.frame >= part.attrs.columns * part.attrs.rows)
    )
      fail("Sprite needs an image, size, grid and a frame inside the grid.");
    partIds.add(part.id);
  }
  if (skin.bodyRoles !== undefined) {
    keys(skin.bodyRoles, ["root", "head", "torso", "hands", "feet", "tail", "eyes"]);
    for (const role of ["root", "head", "torso"]) {
      if (skin.bodyRoles[role] !== undefined && !boneIds.has(skin.bodyRoles[role]))
        fail("Body role must name a known bone.");
    }
    for (const role of ["hands", "feet", "tail", "eyes"]) {
      const values = skin.bodyRoles[role];
      if (values === undefined) continue;
      if (!Array.isArray(values) || values.length > 128) fail("Body role must be a short list.");
      const known = role === "eyes" ? partIds : boneIds;
      if (new Set(values).size !== values.length || values.some((value) => !known.has(value)))
        fail("Body role must name known parts or bones.");
      if (
        role === "eyes" &&
        values.some((value) => skin.parts.find((part) => part.id === value).shape !== "ellipse")
      )
        fail("Eye roles must use ellipse parts.");
    }
  }
  for (const key of ["expressions", "outfits"]) {
    if (!record(skin[key]) || Object.keys(skin[key]).length > 128) fail("Invalid skin " + key);
    for (const [name, pose] of Object.entries(skin[key])) {
      checkId(name);
      skin[key][name] = readPose(skin, pose);
    }
  }
  if (
    !record(skin.actions) ||
    !Object.hasOwn(skin.actions, "idle") ||
    Object.keys(skin.actions).length > 128
  )
    fail("Skin needs an idle action.");
  for (const [name, action] of Object.entries(skin.actions)) {
    checkId(name);
    keys(action, ["duration", "repeat", "frames", "smooth", "line"]);
    if (action.smooth !== undefined && typeof action.smooth !== "boolean")
      fail("Smooth timing must be true or false.");
    if (
      action.line !== undefined &&
      (typeof action.line !== "string" || action.line.length > 140 || /[\r\n]/.test(action.line))
    )
      fail("Use one line of dialogue up to 140 characters.");
    if (
      !number(action.duration, 100, 60000) ||
      typeof action.repeat !== "boolean" ||
      !Array.isArray(action.frames) ||
      action.frames.length < 2 ||
      action.frames.length > 120
    )
      fail("Invalid action timing.");
    let previous = -1;
    for (const frame of action.frames) {
      keys(frame, ["at", "pose"]);
      if (!number(frame.at, 0, 1) || frame.at <= previous)
        fail("Action frames must be in time order.");
      previous = frame.at;
      frame.pose = readPose(skin, frame.pose);
    }
    if (action.frames[0].at !== 0 || action.frames.at(-1).at !== 1)
      fail("Actions must start at 0 and finish at 1.");
  }
  if (skin.behavior !== undefined) {
    const config = readBehavior(skin.behavior);
    // Idle-only sprites can carry traits without inventing missing moves.
    const hasAction = (name) => Object.hasOwn(skin.actions, name);
    for (const key of ["idleAction", "tapAction", "repeatTapAction"]) {
      if (skin.behavior[key] === undefined && !hasAction(config[key])) {
        config.actions.idle ??= { mood: config.idleMood, durationMs: skin.actions.idle.duration };
        config[key] = "idle";
      }
    }
    for (const key of ["events", "hover"]) {
      if (skin.behavior[key] === undefined) {
        for (const [name, action] of Object.entries(config[key]))
          if (!hasAction(action)) delete config[key][name];
      }
    }
    if (skin.behavior.regions === undefined)
      config.regions = config.regions.filter((r) => Object.hasOwn(config.hover, r.name));
    skin.behavior = config;
    const used = [
      ...skin.behavior.idleActions.map((choice) => choice.action),
      skin.behavior.idleAction,
      skin.behavior.tapAction,
      skin.behavior.repeatTapAction,
      ...Object.values(skin.behavior.events),
      ...Object.values(skin.behavior.hover),
    ];
    if (used.some((name) => !Object.hasOwn(skin.actions, name)))
      fail("Behavior uses a move this skin does not have.");
  }
  if (skin.nature !== undefined) {
    keys(skin.nature, ["mood", "traits", "signature", "source"]);
    for (const key of ["mood", "traits", "signature", "source"])
      if (typeof skin.nature[key] !== "string" || skin.nature[key].length > 500)
        fail("Use short nature settings.");
    if (!Object.hasOwn(skin.actions, skin.nature.signature)) fail("Unknown signature move.");
  }
  if (skin.world !== undefined) skin.world = readWorldRules(skin.world);
  return skin;
}

export function resolveSkinBehavior(skin, behavior) {
  const config = { ...skin.behavior, ...behavior };
  if (
    behavior !== undefined &&
    (!record(behavior) ||
      ["memory", "personality", "actions", "feelingChanges"].some(
        (key) => behavior[key] !== undefined && !record(behavior[key]),
      ))
  )
    throw new TypeError("Invalid behavior settings.");
  for (const key of ["personality", "memory", "actions", "feelingChanges"])
    if (behavior?.[key] && skin.behavior?.[key])
      config[key] = { ...skin.behavior[key], ...behavior[key] };
  const mood = skin.nature?.mood;
  config.idleMood =
    behavior?.idleMood ?? (mood?.trim() && mood.length <= 40 ? mood : skin.behavior?.idleMood);
  return readBehavior(config);
}
function blend(a, b, t) {
  return typeof a === "number" && typeof b === "number" ? a + (b - a) * t : t < 0.5 ? a : b;
}
/** Sample a complete pose. Unspecified joints and drawing properties return to the skin base. */
export function sampleAction(skin, name, progress) {
  const action = Object.hasOwn(skin.actions, name) ? skin.actions[name] : null;
  if (!action || !number(progress, 0, 1)) fail("Invalid action or progress.");
  const right = action.frames.findIndex((f) => f.at >= progress);
  const a = action.frames[Math.max(0, right - 1)],
    b = action.frames[Math.max(0, right)];
  const u = a === b ? 0 : (progress - a.at) / (b.at - a.at);
  const t = action.smooth ? u * u * (3 - 2 * u) : u;
  const pose = { bones: {}, parts: {} };
  for (const bone of skin.bones) {
    pose.bones[bone.id] = {};
    for (const key of ["rotate", "x", "y", "scaleX", "scaleY"])
      pose.bones[bone.id][key] = blend(
        a.pose.bones[bone.id]?.[key] ?? (key.startsWith("scale") ? 1 : 0),
        b.pose.bones[bone.id]?.[key] ?? (key.startsWith("scale") ? 1 : 0),
        t,
      );
  }
  for (const part of skin.parts) {
    pose.parts[part.id] = {};
    const left = { ...part.attrs, ...a.pose.parts[part.id] },
      rightPart = { ...part.attrs, ...b.pose.parts[part.id] };
    for (const key of new Set([...Object.keys(left), ...Object.keys(rightPart)])) {
      const value =
        key === "frame"
          ? t < 1
            ? left[key]
            : rightPart[key]
          : blend(left[key], rightPart[key], t);
      if (value !== undefined) pose.parts[part.id][key] = value;
    }
  }
  return pose;
}
