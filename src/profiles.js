import { readBehavior } from "./settings.js";

const profiles = {
  wizard: ["curious", "wise and playful", "cast"],
  astronaut: ["wonder", "calm and brave", "scan"],
  ninja: ["alert", "quiet and patient", "vanish"],
  pirate: ["bold", "cheerful and daring", "salute"],
  explorer: ["curious", "open and patient", "discover"],
  android: ["focused", "precise and friendly", "scan"],
  knight: ["proud", "loyal and steady", "salute"],
  ranger: ["calm", "watchful and kind", "aim"],
  scientist: ["curious", "bright and thoughtful", "eureka"],
  dragon: ["proud", "bold and warm", "roar"],
  cat: ["playful", "independent and curious", "pounce"],
  pilot: ["confident", "brave and friendly", "salute"],
};

const moves = {
  wizard: { head: 10, "right-arm": -55, "right-forearm": -80, "right-hand": -28 },
  astronaut: { head: 8, root: { y: -12 }, "left-arm": 35, "right-arm": -35 },
  ninja: { head: 12, "left-arm": -30, "right-arm": 25, "left-thigh": -12 },
  pirate: { head: -10, "right-arm": -135, "right-hand": 30 },
  explorer: { head: -18, torso: -8, "left-arm": -35 },
  android: { head: 0, torso: 0, "right-arm": -55, "right-forearm": -40 },
  knight: { head: -8, "right-arm": -130, "right-forearm": -35 },
  ranger: { head: 10, "left-arm": -65, "right-arm": -25 },
  scientist: { head: -14, "right-arm": -55, "right-forearm": -115 },
  dragon: { head: 15, root: { y: -8 }, "left-arm": 60, "right-arm": -60 },
  cat: {
    head: 18,
    root: { y: -10 },
    "left-thigh": 23,
    "right-thigh": -23,
    "left-arm": 85,
    "right-arm": -85,
  },
  pilot: { head: -8, "left-arm": -80, "right-arm": -45 },
};

export function applyProfile(skin, { role, palette }, clip) {
  const [mood, traits, signature] = profiles[role];
  const personality = {
    wizard: { curiosity: 90, playfulness: 70 },
    astronaut: { curiosity: 85, confidence: 75 },
    ninja: { patience: 90, sensitivity: 30 },
    pirate: { confidence: 80, playfulness: 75, ego: 65 },
    explorer: { curiosity: 90, friendliness: 65 },
    android: { patience: 85, confidence: 70 },
    knight: { confidence: 85, friendliness: 75, ego: 70 },
    ranger: { patience: 80, sensitivity: 35 },
    scientist: { curiosity: 95, patience: 75 },
    dragon: { confidence: 80, ego: 85, playfulness: 65 },
    cat: { curiosity: 80, patience: 35, ego: 75 },
    pilot: { confidence: 85, friendliness: 70 },
  }[role];

  const style = [
    { trait: "patience", value: 78, tempo: 1.08, description: "Takes time to consider each step." },
    {
      trait: "sensitivity",
      value: 85,
      tempo: 1.2,
      description: "Hesitates before trying something new.",
    },
    { trait: "confidence", value: 96, tempo: 0.82, description: "Jumps in at the first chance." },
    { trait: "playfulness", value: 92, tempo: 0.95, description: "Likes to surprise you." },
  ][palette];
  personality[style.trait] = style.value;
  const bones = Object.fromEntries(
    Object.entries(moves[role]).map(([id, value]) => [
      id,
      typeof value === "number" ? { rotate: value } : value,
    ]),
  );
  const duration = Math.round(
    (role === "wizard" ? 2300 : role === "ninja" ? 1200 : 1650) * style.tempo,
  );
  const move = clip(duration, { bones });
  skin.actions[signature] = move;
  const middle = move.frames[1].pose;
  const windup = {
    bones: { head: { rotate: -bones.head.rotate / 2 }, torso: { rotate: 3, y: 3 } },
  };
  const finish = {
    bones: { head: { rotate: bones.head.rotate / 3 }, torso: { rotate: -2, y: -1 } },
  };
  if (role === "wizard") {
    windup.bones["right-arm"] = { rotate: -22 };
    windup.bones["right-forearm"] = { rotate: 36 };
    windup.parts = { orb: { rx: 3, ry: 3, opacity: 0.5 } };
    middle.parts = { orb: { opacity: 1 }, aura: { opacity: 0.6 }, rays: { opacity: 1 } };
    finish.bones["right-arm"] = { rotate: -49 };
    finish.bones["right-forearm"] = { rotate: -55 };
    finish.parts = { aura: { opacity: 0.1, rx: 25, ry: 25 } };
  } else if (role === "scientist") {
    middle.bones["right-forearm"] = { rotate: -64 };
    middle.bones.head = { rotate: 9 };
    middle.parts = { bulb: { opacity: 1 }, idea: { opacity: 1 } };
    finish.parts = { bulb: { opacity: 0.25 } };
  } else if (role === "pirate" || role === "explorer") {
    middle.bones["left-arm"] = { rotate: role === "pirate" ? 45 : 62 };
    middle.bones["left-forearm"] = { rotate: 48 };
    middle.bones["left-hand"] = { rotate: -84 };
    middle.parts = { chart: { opacity: 1 }, route: { opacity: 1 } };
  } else if (role === "ranger") {
    middle.bones["left-arm"] = { rotate: 67 };
    middle.bones["left-forearm"] = { rotate: 20 };
    middle.bones["right-forearm"] = { rotate: 125 };
    middle.parts = { bow: { opacity: 1 }, arrow: { opacity: 1 } };
  } else if (role === "knight") {
    middle.bones["left-arm"] = { rotate: 28 };
    middle.bones["left-forearm"] = { rotate: -94 };
    middle.bones["left-hand"] = { rotate: 60 };
  } else if (role === "pilot") {
    middle.bones["right-arm"] = { rotate: -96 };
    middle.parts = { plane: { opacity: 1 } };
    finish.bones["right-arm"] = { rotate: -60 };
    finish.parts = { plane: { opacity: 0.35 } };
  } else if (role === "ninja") {
    middle.parts = Object.fromEntries(skin.parts.map((part) => [part.id, { opacity: 0 }]));
    middle.bones.root = { x: 20, y: -15 };
    windup.bones.root = { y: 6, scaleY: 0.94 };
    finish.bones.root = { x: -14, rotate: -7 };
  } else if (role === "dragon") {
    middle.parts = {
      mouth: { d: "M-10 15Q0 9 10 15Q8 29 0 29Q-8 29 -10 15Z", fill: "#723e49" },
      teeth: { opacity: 1 },
    };
    middle.bones.head.scaleX = 1.12;
    middle.bones.head.scaleY = 1.12;
  } else if (role === "cat" || role === "astronaut") {
    windup.bones.root = { scaleY: 0.91, y: 5 };
    finish.bones.root = { y: 4, scaleY: 0.94 };
  }
  move.frames.splice(1, 0, { at: [0.22, 0.3, 0.14, 0.18][palette], pose: windup });
  move.frames.splice(3, 0, { at: 0.79, pose: finish });
  if (role === "android" || role === "astronaut") {
    middle.parts = {
      "left-eye": { cx: -9 },
      "right-eye": { cx: 15 },
      pulse: { stroke: "#ffef81", "stroke-width": 6 },
    };
    windup.parts = { "left-eye": { cx: -15 }, "right-eye": { cx: 9 } };
    finish.parts = { "left-eye": { ry: 2 }, "right-eye": { ry: 2 } };
  }
  const tilt = bones.head.rotate;
  skin.actions.idle.frames.splice(1, 0, {
    at: 0.45,
    pose: {
      bones: {
        head: { rotate: tilt / 3, y: -1 },
        torso: { y: -2 },
        "left-arm": { rotate: 4 },
        "right-arm": { rotate: -3 },
      },
    },
  });
  skin.actions.idle.duration = 3000 + (personality.patience ?? 50) * 25;
  skin.expressions.concerned = {
    bones: { head: { rotate: -5 } },
    parts: {
      "left-brow": { y: -10 },
      "right-brow": { y: -10 },
      mouth: { d: "M-8 23 Q0 17 8 23", fill: "none" },
      teeth: { opacity: 0 },
      tongue: { opacity: 0 },
    },
  };
  skin.expressions.annoyed = {
    parts: {
      ...skin.expressions.concerned.parts,
      "left-eye": { ry: 2 },
      "right-eye": { ry: 2 },
      "left-brow": { y: -8 },
      "right-brow": { y: -7 },
    },
  };
  skin.bodyRoles = {
    root: "root",
    head: "head",
    torso: "torso",
    hands: ["left-hand", "right-hand"],
    feet: ["left-foot", "right-foot"],
    eyes: ["left-eye", "right-eye"],
  };
  skin.nature = {
    mood,
    traits: traits[0].toUpperCase() + traits.slice(1) + ". " + style.description,
    signature,
    source: "Original starter role",
  };
  skin.behavior = {
    idleMood: mood,
    personality,
    actions: {
      [signature]: { mood, durationMs: duration, energy: -6 },
      rest: { mood: "sleepy", durationMs: 5000, energy: 24 },
    },
    idleActions: [
      { action: signature, minEnergy: 20, weight: 2, cooldownMs: 18000 },
      { action: "look" },
      { action: "rest", maxEnergy: 40 },
    ],
    hover: {
      head: role === "cat" ? signature : "look",
      body: signature,
      hands: "wave",
      feet: role === "ninja" ? signature : "dance",
    },
    events: { ...readBehavior().events, "task.done": signature },
    repeatTapAction: personality.ego >= 70 ? signature : "shy",
  };
  const torso = skin.bones.find((joint) => joint.id === "torso");
  if (role === "astronaut" || role === "knight") torso.scaleX = 1.1;
  if (role === "ninja" || role === "ranger") torso.scaleX = 0.94;
  const head = skin.bones.find((joint) => joint.id === "head");
  head.scaleX /= torso.scaleX ?? 1;
  if (role === "ninja" || role === "android" || role === "knight")
    skin.parts.find((part) => part.id === "mouth").attrs.d = "M-8 20 L8 20";
  return skin;
}
