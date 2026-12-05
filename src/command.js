import { readPose, readSkin } from "./skin.js";

/** Validate a model or host command without touching a page. */
export function readCommand(skin, command) {
  if (
    !command ||
    typeof command !== "object" ||
    Array.isArray(command) ||
    Object.keys(command).some(
      (k) => !["action", "expression", "outfit", "pose", "reset"].includes(k),
    )
  )
    throw new TypeError("Invalid pet command.");
  // Validate everything before changing anything.
  for (const [key, collection] of [
    ["action", "actions"],
    ["expression", "expressions"],
    ["outfit", "outfits"],
  ]) {
    if (
      command[key] !== undefined &&
      command[key] !== null &&
      (typeof command[key] !== "string" || !Object.hasOwn(skin[collection], command[key]))
    )
      throw new TypeError("Unknown skin " + key);
  }
  if (command.action === null) throw new TypeError("Action cannot be null.");
  if (command.reset !== undefined && typeof command.reset !== "boolean")
    throw new TypeError("Reset must be true or false.");
  const pose =
    command.pose === undefined || command.pose === null
      ? command.pose
      : readPose(skin, command.pose);
  return { ...command, ...(pose === undefined ? {} : { pose }) };
}

/** Every named joint is controllable. Names come from the supplied skin. */
export function getControls(value) {
  const skin = readSkin(value);
  return {
    bones: skin.bones.map((bone) => ({
      ...bone,
      fields: ["rotate", "x", "y", "scaleX", "scaleY"],
    })),
    parts: skin.parts.map(({ id, bone, shape, attrs }) => ({
      id,
      bone,
      shape,
      fields: Object.keys(attrs),
    })),
    actions: Object.keys(skin.actions),
    expressions: Object.keys(skin.expressions),
    outfits: Object.keys(skin.outfits),
  };
}
