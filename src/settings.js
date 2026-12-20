const originalActions = {
  wave: "friendly",
  happy: "happy",
  dance: "playful",
  shy: "bashful",
  look: "curious",
  rest: "sleepy",
};
export function readBehavior(value = {}) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some(
      (k) =>
        ![
          "actions",
          "idleMood",
          "events",
          "hover",
          "regions",
          "idleAfterMs",
          "idleAction",
          "idleActions",
          "idleJitterMs",
          "hoverDelayMs",
          "tapAction",
          "repeatTapAction",
          "repeatTapCount",
          "repeatTapWindowMs",
          "feelingChanges",
          "personality",
          "memory",
        ].includes(k),
    )
  )
    throw new TypeError("Invalid behavior settings.");
  const result = {
    feelingChanges: {},
    idleMood: "calm",
    actions: Object.fromEntries(
      Object.entries(originalActions).map(([name, mood]) => [
        name,
        { mood, durationMs: name === "rest" ? 6000 : 2200 },
      ]),
    ),
    events: {
      "page.changed": "look",
      "chat.opened": "wave",
      "chat.closed": "wave",
      "chat.done": "happy",
      "chat.error": "shy",
      "task.started": "look",
      "task.done": "happy",
      "task.error": "shy",
    },
    hover: { head: "shy", body: "wave", feet: "dance" },
    regions: [
      { name: "head", left: 0.2, top: 0, right: 0.85, bottom: 0.35 },
      { name: "body", left: 0.2, top: 0.35, right: 0.85, bottom: 0.78 },
      { name: "feet", left: 0.2, top: 0.78, right: 0.85, bottom: 1 },
    ],
    idleAfterMs: 45000,
    idleAction: "rest",
    idleActions: [],
    idleJitterMs: 0,
    hoverDelayMs: 900,
    tapAction: "happy",
    repeatTapAction: "shy",
    repeatTapCount: 3,
    repeatTapWindowMs: 2500,
    personality: {
      curiosity: 50,
      confidence: 50,
      patience: 50,
      friendliness: 50,
      ego: 50,
      playfulness: 50,
      sensitivity: 50,
    },
    memory: { rememberInteractions: false, forgetAfterMinutes: 60 },
  };
  const record = (x) => x && typeof x === "object" && !Array.isArray(x);
  if (value.personality !== undefined) {
    if (
      !record(value.personality) ||
      Object.keys(value.personality).some((k) => !Object.hasOwn(result.personality, k))
    )
      throw new TypeError("Invalid personality settings.");
    for (const n of Object.values(value.personality))
      if (!Number.isInteger(n) || n < 0 || n > 100)
        throw new TypeError("Personality values must be 0 to 100.");
    result.personality = { ...result.personality, ...value.personality };
  }
  if (value.memory !== undefined) {
    if (
      !record(value.memory) ||
      Object.keys(value.memory).some(
        (k) => !["rememberInteractions", "forgetAfterMinutes"].includes(k),
      )
    )
      throw new TypeError("Invalid memory settings.");
    result.memory = { ...result.memory, ...value.memory };
    if (
      typeof result.memory.rememberInteractions !== "boolean" ||
      !Number.isInteger(result.memory.forgetAfterMinutes) ||
      result.memory.forgetAfterMinutes < 1 ||
      result.memory.forgetAfterMinutes > 10080
    )
      throw new TypeError("Invalid memory settings.");
  }
  if (value.idleMood !== undefined) {
    if (typeof value.idleMood !== "string" || !value.idleMood.trim() || value.idleMood.length > 40)
      throw new TypeError("Use a short idle mood.");
    result.idleMood = value.idleMood;
  }
  const name = (x) =>
    typeof x === "string" &&
    /^[a-z][a-z0-9_.-]{0,63}$/i.test(x) &&
    !["constructor", "prototype", "__proto__"].includes(x);
  if (value.feelingChanges !== undefined) {
    if (!record(value.feelingChanges) || Object.keys(value.feelingChanges).length > 128)
      throw new TypeError("Invalid feeling changes.");
    for (const [source, changes] of Object.entries(value.feelingChanges)) {
      if (!name(source) || !record(changes) || !Object.keys(changes).length)
        throw new TypeError("Use an event name and at least one feeling.");
      for (const [key, change] of Object.entries(changes)) {
        if (
          !["energy", "comfort", "trust", "annoyance", "boredom"].includes(key) ||
          !Number.isInteger(change) ||
          Math.abs(change) > 100
        )
          throw new TypeError("Use a known feeling and a whole number from -100 to 100.");
      }
      result.feelingChanges[source] = { ...changes };
    }
  }
  if (value.actions !== undefined) {
    if (!record(value.actions) || Object.keys(value.actions).length > 128)
      throw new TypeError("Invalid action settings.");
    for (const [id, action] of Object.entries(value.actions)) {
      if (
        !name(id) ||
        !record(action) ||
        Object.keys(action).some(
          (k) => !["mood", "durationMs", "holdMs", "energy", "comfort"].includes(k),
        ) ||
        typeof action.mood !== "string" ||
        !action.mood.trim() ||
        action.mood.length > 40 ||
        !Number.isInteger(action.durationMs) ||
        action.durationMs < 100 ||
        action.durationMs > 60000
      )
        throw new TypeError("Invalid action mood or duration.");
      for (const key of ["energy", "comfort"])
        if (
          action[key] !== undefined &&
          (!Number.isFinite(action[key]) || Math.abs(action[key]) > 100)
        )
          throw new TypeError("Action energy and comfort must be between -100 and 100.");
      if (
        action.holdMs !== undefined &&
        (!Number.isInteger(action.holdMs) || action.holdMs < 0 || action.holdMs > 60000)
      )
        throw new TypeError("Mood hold time must be 0 to 60000 ms.");
      result.actions[id] = { ...action };
    }
  }
  for (const key of ["events", "hover"])
    if (value[key] !== undefined) {
      if (!record(value[key]) || Object.keys(value[key]).length > 128)
        throw new TypeError("Invalid reaction map.");
      result[key] = {};
      for (const [id, action] of Object.entries(value[key])) {
        if (!name(id) || typeof action !== "string" || !Object.hasOwn(result.actions, action))
          throw new TypeError("Reaction needs a known action.");
        result[key][id] = action;
      }
    }
  if (value.regions !== undefined) {
    if (!Array.isArray(value.regions) || value.regions.length > 32)
      throw new TypeError("Use at most 32 hover regions.");
    const names = new Set();
    result.regions = value.regions.map((region) => {
      if (
        !record(region) ||
        Object.keys(region).some((k) => !["name", "left", "top", "right", "bottom"].includes(k)) ||
        !name(region.name) ||
        names.has(region.name) ||
        !["left", "top", "right", "bottom"].every(
          (k) => Number.isFinite(region[k]) && region[k] >= 0 && region[k] <= 1,
        ) ||
        region.left >= region.right ||
        region.top >= region.bottom ||
        !Object.hasOwn(result.hover, region.name)
      )
        throw new TypeError("Invalid hover region.");
      names.add(region.name);
      return { ...region };
    });
  }
  for (const [key, min, max] of [
    ["idleAfterMs", 0, 86400000],
    ["idleJitterMs", 0, 86400000],
    ["hoverDelayMs", 100, 60000],
    ["repeatTapCount", 2, 20],
    ["repeatTapWindowMs", 100, 60000],
  ]) {
    if (value[key] !== undefined) {
      if (!Number.isInteger(value[key]) || value[key] < min || value[key] > max)
        throw new TypeError("Invalid behavior timing.");
      result[key] = value[key];
    }
  }
  for (const key of ["idleAction", "tapAction", "repeatTapAction"])
    if (value[key] !== undefined) {
      if (typeof value[key] !== "string" || !Object.hasOwn(result.actions, value[key]))
        throw new TypeError("Unknown reaction action.");
      result[key] = value[key];
    }
  if (value.idleActions !== undefined) {
    if (!Array.isArray(value.idleActions) || value.idleActions.length > 128)
      throw new TypeError("Use at most 128 idle choices.");
    const seen = new Set();
    result.idleActions = Array.from(value.idleActions, (item) => {
      if (
        !record(item) ||
        Object.keys(item).some(
          (key) =>
            !["action", "weight", "cooldownMs", "minEnergy", "maxEnergy", "minComfort"].includes(
              key,
            ),
        ) ||
        typeof item.action !== "string" ||
        !Object.hasOwn(result.actions, item.action) ||
        seen.has(item.action)
      )
        throw new TypeError("Idle choices need unique, known actions.");
      const choice = {
        weight: 1,
        cooldownMs: 0,
        minEnergy: 0,
        maxEnergy: 100,
        minComfort: 0,
        ...item,
      };
      if (
        !Number.isFinite(choice.weight) ||
        choice.weight <= 0 ||
        choice.weight > 100 ||
        !Number.isInteger(choice.cooldownMs) ||
        choice.cooldownMs < 0 ||
        choice.cooldownMs > 86400000 ||
        ![choice.minEnergy, choice.maxEnergy, choice.minComfort].every(
          (n) => Number.isFinite(n) && n >= 0 && n <= 100,
        ) ||
        choice.minEnergy > choice.maxEnergy
      )
        throw new TypeError("Invalid idle choice weight, cooldown or needs.");
      seen.add(item.action);
      return choice;
    });
  }
  return result;
}
