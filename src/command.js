import { readPose, readSkin } from "./skin.js";

const phrases = {
  roll: ["roll up", "rollup", "barrel roll", "flip"],
  wave: ["wave hello"],
  happy: ["happy hop", "hop"],
  heart: ["send a heart"],
  surprise: ["surprise me"],
  shy: ["shy smile"],
  look: ["look closer"],
  rest: ["take a break"],
};
const words = (value) =>
  value
    .toLowerCase()
    .replace(/[\s_-]+/g, " ")
    .trim();

function match(text, actions, { name = "", aliases = {} } = {}, last) {
  if (typeof text !== "string" || text.length > 500) return;
  let request = words(
    text
      .trim()
      .replace(/[!?.]+$/, "")
      .replaceAll(",", " "),
  );
  const pet = words(name);
  if (pet && request.startsWith(pet + " ")) request = request.slice(pet.length + 1);
  request = request
    .replace(/^(?:please )?(?:(?:can|could|would) you )?(?:please )?/, "")
    .replace(/ please$/, "");
  if (pet && request.endsWith(" " + pet)) request = request.slice(0, -pet.length - 1);
  if (last && ["again", "one more time"].includes(request))
    return actions.includes(last) ? last : undefined;
  const move = request.replace(/^do (?:an? )?/, "");
  return (
    actions.find((id) => words(id) === move) ??
    actions.find(
      (id) => Object.hasOwn(aliases, id) && aliases[id].some((alias) => words(alias) === move),
    ) ??
    actions.find((id) => Object.hasOwn(phrases, id) && phrases[id].includes(move))
  );
}

/** One gesture history per conversation. Unmatched text belongs to the host. */
export function createGestures(pet, options = {}) {
  if (options.name !== undefined && (typeof options.name !== "string" || options.name.length > 80))
    throw new TypeError("Use a short pet name.");
  let last;
  const actions = () =>
    pet.getAvailableActions().filter((id) => !["idle", "thinking", "talking"].includes(id));
  for (const [id, aliases] of Object.entries(options.aliases ?? {})) {
    if (
      !actions().includes(id) ||
      !Array.isArray(aliases) ||
      aliases.some((a) => typeof a !== "string" || !a.trim() || a.length > 80)
    )
      throw new TypeError("Use short aliases for a known gesture.");
  }
  const play = (action) => {
    if (!actions().includes(action) || !pet.command({ action })) return false;
    last = action;
    return true;
  };
  return {
    actions,
    play,
    match: (text) => match(text, actions(), options, last),
    replay: () => play(last),
    clear: () => {
      last = undefined;
    },
  };
}

export function commandFromText(text, skin, options) {
  if (typeof text !== "string" || text.length > 500)
    throw new TypeError("Use a short action phrase.");
  const action = match(text, Object.keys(skin.actions), options);
  if (action) return { action };
  for (const name of Object.keys(skin.expressions))
    if ([words(name), "show " + words(name)].includes(words(text))) return { expression: name };
  throw new TypeError(
    "No matching action. Use an action name or connect your own AI command adapter.",
  );
}

/** Validate a model or host command without touching a page. */
export function readCommand(skin, command) {
  if (
    !command ||
    typeof command !== "object" ||
    Array.isArray(command) ||
    Object.keys(command).some(
      (k) => !["action", "duration", "expression", "outfit", "pose", "reset"].includes(k),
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
  if (
    command.duration !== undefined &&
    (!command.action ||
      !Number.isInteger(command.duration) ||
      command.duration < 100 ||
      command.duration > 60000)
  )
    throw new TypeError("Use an action with a duration of 100 to 60000 ms.");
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
