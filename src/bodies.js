import { makeSkin, presets } from "./presets.js";
import { readBehavior } from "./settings.js";
import { readSkin } from "./skin.js";

export const bodies = [
  { id: "white-rabbit", name: "White Rabbit", role: "Wonderland timekeeper" },
  { id: "cheshire-cat", name: "Cheshire Cat", role: "Wonderland trickster" },
  { id: "cat", name: "Marmalade", role: "four-legged cat" },
  { id: "bird", name: "Pip Bird", role: "winged bird" },
  { id: "ghost", name: "Glim Ghost", role: "floating ghost" },
  { id: "drone", name: "Orbit Drone", role: "mechanical drone" },
  { id: "worm", name: "Mallow Worm", role: "flexible worm" },
  { id: "robot", name: "Tick Robot", role: "pixel robot" },
];

const credit = {
  author: "hkgonebad — Harikrishna Nair",
  license: "MIT",
  source: "Original starter body",
};
function skinBase(id, bones, parts, actions, bodyRoles, mood, traits, signature, personality) {
  const { head, eyes = [] } = bodyRoles;
  const turn = (angle) => move(head, angle);
  const all = {
    look: action(900, false, [{}, turn(16)]),
    shy: action(1300, false, [{}, turn(-17)]),
    thinking: action(1700, true, [turn(-7), turn(7)]),
    talking: action(400, true, [turn(3), turn(-3)]),
    ...actions,
  };
  return readSkin({
    version: 1,
    id,
    name: bodies.find((body) => body.id === id).name,
    credit,
    width: 160,
    height: 160,
    bones,
    parts,
    actions: all,
    expressions: {
      concerned: { ...turn(-12), parts: Object.fromEntries(eyes.map((id) => [id, { ry: 2 }])) },
      annoyed: {
        ...turn(12),
        parts:
          id === "robot"
            ? { "eye-left": { height: 2 }, "eye-right": { height: 2 } }
            : Object.fromEntries(eyes.map((id) => [id, { ry: 1 }])),
      },
    },
    outfits: {},
    bodyRoles,
    nature: { mood, traits, signature, source: credit.source },
    behavior: {
      idleMood: mood,
      personality,
      hover: { head: "look", body: "happy", hands: "wave", feet: "dance", tail: signature },
      events: { ...readBehavior().events, "task.done": signature },
      actions: {
        [signature]: { mood, durationMs: all[signature].duration, energy: -5 },
        rest: { mood: "sleepy", durationMs: 4000, energy: 20 },
      },
      idleActions: [
        { action: signature, minEnergy: 25, cooldownMs: 20000 },
        { action: signature === "look" ? "wave" : "look" },
        { action: "rest", maxEnergy: 40 },
      ],
    },
  });
}
const bone = (id, parent, x, y, min = -45, max = 45) => ({ id, parent, x, y, min, max });
const part = (id, bone, shape, attrs) => ({ id, bone, shape, attrs });
const e = (id, bone, cx, cy, rx, ry, fill, extra = {}) =>
  part(id, bone, "ellipse", { cx, cy, rx, ry, fill, ...extra });
const c = (id, bone, cx, cy, r, fill) => part(id, bone, "circle", { cx, cy, r, fill });
const r = (id, bone, x, y, width, height, fill, extra = {}) =>
  part(id, bone, "rect", { x, y, width, height, rx: 3, fill, ...extra });
const p = (id, bone, d, fill, extra = {}) => part(id, bone, "path", { d, fill, ...extra });
const action = (duration, repeat, poses) => ({
  smooth: true,
  duration,
  repeat,
  frames: [
    { at: 0, pose: poses[0] },
    { at: 0.5, pose: poses[1] },
    { at: 1, pose: poses[0] },
  ],
});
const sequence = (duration, beats) => ({
  duration,
  repeat: false,
  smooth: true,
  frames: [{ at: 0, pose: {} }, ...beats.map(([at, pose]) => ({ at, pose })), { at: 1, pose: {} }],
});
const move = (b, degrees) => ({ bones: { [b]: { rotate: degrees } } });
const makeCat = () => {
  const b = [
    bone("root", null, 80, 100, -12, 12),
    bone("body", "root", 0, 0, -18, 18),
    bone("head", "body", 28, -14, -35, 35),
    bone("tail", "body", -31, -3, -80, 80),
  ];
  const parts = [
    e("body-shape", "body", 0, 0, 40, 20, "#d98958"),
    e("head-shape", "head", 7, -3, 22, 20, "#e8a46f"),
    p("ears", "head", "M-12 -10 L-17 -34 L5 -18 Z", "#d98958"),
    p("ear-right", "head", "M13 -18 L28 -34 L27 -8 Z", "#d98958"),
    p("tail-shape", "tail", "M3 7 C-42 1 -44 -31 -30 -33 C-18 -34 -35 -9 5 -6 Z", "#d98958"),
    e("eye-left", "head", -1, -5, 2.5, 3.5, "#22252d"),
    e("eye-right", "head", 15, -5, 2.5, 3.5, "#22252d"),
    e("muzzle", "head", 8, 5, 9, 5, "#f5d0a9"),
    p("inner-ear", "head", "M-10 -17 L-13 -27 L-3 -20 Z M18 -19 L25 -27 L24 -15 Z", "#f1b597"),
    p("chest", "body", "M11 -10 Q23 7 38 -2 Q31 13 18 16 Z", "#f7d3a9"),
    p("markings", "body", "M-26 -15 L-19 -4 L-16 -18 Z M-9 -19 L-2 -7 L2 -20 Z", "#b85b31"),
    p("nose", "head", "M4 1 L11 1 L7 5 Z", "#603532"),
    p("stripe", "head", "M1 -22 L6 -14 L10 -22 Z", "#aa512e"),
    p("whiskers", "head", "M-7 2 L-20 0 M-7 6 L-19 8 M22 2 L33 0 M22 6 L33 8", "none", {
      stroke: "#603532",
      "stroke-width": 1.3,
    }),
  ];
  for (const [id, x] of [
    ["rear", -27],
    ["rear-far", -13],
    ["front-far", 10],
    ["front", 24],
  ]) {
    b.push(bone(id, "body", x, 12, -30, 30));
    parts.push(
      r(id + "-leg", id, -5, 0, 10, 17, id.endsWith("far") ? "#ac5834" : "#da8650"),
      e(id + "-paw", id, 1, 17, 6, 4, "#f7d3a9"),
    );
  }
  const idle = action(2600, true, [
    { bones: { head: { rotate: -3 }, tail: { rotate: 8 } } },
    { bones: { head: { rotate: 5 }, tail: { rotate: -16 } } },
  ]);
  const actions = {
    idle,
    wave: action(500, false, [{}, move("tail", 50)]),
    happy: action(650, false, [{}, move("body", -12)]),
    rest: action(900, false, [{}, move("body", 10)]),
    dance: sequence(1750, [
      [0.16, { bones: { head: { rotate: 12 }, tail: { rotate: -25 } } }],
      [
        0.4,
        {
          bones: {
            tail: { rotate: -34 },
            front: { rotate: 24 },
            rear: { rotate: -14 },
            body: { rotate: -7 },
          },
        },
      ],
      [
        0.64,
        {
          bones: {
            tail: { rotate: 34 },
            front: { rotate: -24 },
            rear: { rotate: 14 },
            head: { rotate: -12 },
          },
        },
      ],
      [0.84, move("tail", -13)],
    ]),
  };
  return skinBase(
    "cat",
    b,
    parts,
    actions,
    {
      root: "root",
      head: "head",
      torso: "body",
      feet: ["rear", "rear-far", "front-far", "front"],
      tail: ["tail"],
      eyes: ["eye-left", "eye-right"],
    },
    "curious",
    "Twitches its tail when excited",
    "dance",
    { playfulness: 85, patience: 30 },
  );
};

const makeBird = () => {
  const b = [
    bone("root", null, 80, 98, -12, 12),
    bone("body", "root", 0, 0, -15, 15),
    bone("head", "body", 0, -25, -35, 35),
    bone("wing-left", "body", -18, -3, -85, 85),
    bone("wing-right", "body", 18, -3, -85, 85),
    bone("tail", "body", 0, 18, -40, 40),
  ];
  const parts = [
    e("body-shape", "body", 0, 0, 27, 35, "#50a7a1"),
    e("head-shape", "head", 0, -3, 21, 20, "#79c9ae"),
    p("beak", "head", "M17 -4 L34 1 L17 5 Z", "#f2b64e"),
    e("eye", "head", 8, -8, 3, 4, "#202630"),
    p("wing-left-shape", "wing-left", "M0 0 Q-33 -20 -28 15 Q-15 28 3 14 Z", "#328982"),
    p("wing-right-shape", "wing-right", "M0 0 Q33 -20 28 15 Q15 28 -3 14 Z", "#328982"),
    p("tail-shape", "tail", "M-12 0 L-22 26 L-3 18 L0 29 L8 17 L22 24 L12 0 Z", "#f2b64e"),
    e("breast", "body", 1, 6, 17, 23, "#bbefd4"),
    p("crest", "head", "M-11 -17Q-27 -33 -10 -30L-2 -23Q-3 -36 5 -32Q11 -28 7 -18Z", "#e9904e"),
    e("cheek", "head", 7, 2, 6, 4, "#f0aa72"),
    c("shine", "head", 9, -9, 1.2, "#fff6d2"),
    p("feathers", "wing-right", "M8 4Q15 7 26 1M8 11Q16 15 25 9", "none", {
      stroke: "#73cbb0",
      "stroke-width": 2,
    }),
    r("feet", "root", -12, 34, 24, 5, "#dd8845"),
  ];
  const actions = {
    idle: action(650, true, [move("root", -2), move("root", 2)]),
    wave: sequence(1350, [
      [0.17, move("head", 12)],
      [
        0.35,
        { bones: { "wing-right": { rotate: -70 }, head: { rotate: -16 }, tail: { rotate: 15 } } },
      ],
      [0.52, move("wing-right", -19)],
      [0.71, { bones: { "wing-right": { rotate: -64 }, head: { rotate: -8 } } }],
    ]),
    happy: action(550, false, [{}, move("root", -10)]),
    rest: action(800, false, [{}, move("head", 25)]),
    dance: action(500, true, [move("wing-left", -65), move("wing-right", 65)]),
  };
  return skinBase(
    "bird",
    b,
    parts,
    actions,
    {
      root: "root",
      head: "head",
      torso: "body",
      hands: ["wing-left", "wing-right"],
      feet: ["root"],
      tail: ["tail"],
      eyes: ["eye"],
    },
    "cheerful",
    "Quick to greet a visitor",
    "wave",
    { confidence: 80, friendliness: 95 },
  );
};

const makeGhost = () => {
  const b = [
    bone("root", null, 80, 74, -20, 20),
    { ...bone("body", "root", 0, 0, -18, 18), travel: 9 },
    bone("tail-a", "body", 0, 23, -35, 35),
    bone("head", "body", 0, -18, -20, 20),
  ];
  const parts = [
    e("body-shape", "body", 0, 0, 34, 43, "#a8d7e8", { opacity: 0.88 }),
    p("hem", "tail-a", "M-31 -10 Q0 2 31 -10 L33 28 L15 20 L0 32 L-15 20 L-33 28 Z", "#91c8de"),
    e("eye-left", "head", -11, 0, 4, 6, "#35405a"),
    e("eye-right", "head", 11, 0, 4, 6, "#35405a"),
    p("smile", "head", "M-4 7Q0 13 4 7", "none", { stroke: "#30465a", "stroke-width": 1.7 }),
    e("blush-left", "head", -20, 8, 6, 3, "#ef9ca8"),
    e("blush-right", "head", 20, 8, 6, 3, "#ef9ca8"),
    p("gloss", "head", "M-23 -5Q-19 -16 -8 -17", "none", { stroke: "#e6fcff", "stroke-width": 4 }),
    p("star", "body", "M0 -76L4 -66L14 -62L4 -58L0 -48L-4 -58L-14 -62L-4 -66Z", "#ffe896", {
      opacity: 0,
    }),
  ];
  const actions = {
    idle: action(3100, true, [
      { bones: { body: { y: 4 }, "tail-a": { rotate: 7 } } },
      { bones: { body: { y: -6 }, "tail-a": { rotate: -9 } } },
    ]),
    shy: sequence(2100, [
      [0.2, move("head", -10)],
      [
        0.5,
        {
          bones: { body: { y: 7, scaleX: 0.8, scaleY: 0.78 }, head: { rotate: 13 } },
          parts: { "eye-left": { ry: 1 }, "eye-right": { ry: 1 }, star: { opacity: 1 } },
        },
      ],
      [
        0.73,
        {
          bones: { body: { y: -6 }, "tail-a": { rotate: 18 } },
          parts: { star: { opacity: 0.45 } },
        },
      ],
    ]),
    wave: action(500, false, [{}, move("tail-a", -25)]),
    happy: action(550, false, [{}, move("root", -12)]),
    rest: action(800, false, [{}, move("root", 15)]),
    dance: action(600, true, [move("tail-a", -30), move("tail-a", 35)]),
  };
  return skinBase(
    "ghost",
    b,
    parts,
    actions,
    {
      root: "root",
      head: "head",
      torso: "body",
      tail: ["tail-a"],
      eyes: ["eye-left", "eye-right"],
    },
    "gentle",
    "Shy around sudden movement",
    "shy",
    { sensitivity: 80, confidence: 45 },
  );
};

const makeDrone = () => {
  const b = [
    bone("root", null, 80, 85, -20, 20),
    { ...bone("core", "root", 0, 0, -12, 12), travel: 6 },
    bone("eye", "core", 0, -4, -20, 20),
    bone("rotor-left", "core", -32, -17, -80, 80),
    bone("rotor-right", "core", 32, -17, -80, 80),
    bone("arm-left", "core", -23, 14, -50, 50),
    bone("arm-right", "core", 23, 14, -50, 50),
  ];
  const parts = [
    p("coil", "core", "M-38 -18L-28 -7H28L38 -18", "none", {
      stroke: "#35475e",
      "stroke-width": 8,
    }),
    r("shell", "core", -28, -25, 56, 48, "#66758a", { rx: 12 }),
    r("visor", "core", -23, -17, 46, 30, "#192d42", { rx: 12 }),
    r("charge", "core", -9, 17, 18, 3, "#87edda"),
    e("lens", "eye", 0, 0, 13, 10, "#81d8e5"),
    e("pupil", "eye", 2, 0, 4, 5, "#243147"),
    c("glint", "eye", -4, -4, 2, "#fffde0"),
    r("left-rotor", "rotor-left", -12, -4, 24, 8, "#e6b96d", { rx: 4 }),
    r("right-rotor", "rotor-right", -12, -4, 24, 8, "#e6b96d", { rx: 4 }),
    p("arm-left-shape", "arm-left", "M0 0 L-12 16 L0 20 L8 12 Z", "#8799aa"),
    p("arm-right-shape", "arm-right", "M0 0 L12 16 L0 20 L-8 12 Z", "#8799aa"),
    ...["left", "right"].flatMap((side, i) => {
      const joint = "rotor-" + side;
      return [
        e(side + "-halo", joint, 0, 0, 15, 15, "#84f9ea", { opacity: 0 }),
        p(
          side + "-bolt",
          joint,
          i
            ? "M3 0L22 -23L18 -10L39 -29L21 -3L23 -14Z"
            : "M-3 0L-22 -23L-18 -10L-39 -29L-21 -3L-23 -14Z",
          "#ffec90",
          { opacity: 0, stroke: "#fffbe2", "stroke-width": 1.5 },
        ),
      ];
    }),
  ];
  const spark = (angle, left, right) => ({
    bones: { core: { rotate: angle }, "arm-left": { rotate: 35 }, "arm-right": { rotate: -35 } },
    parts: {
      "left-halo": { opacity: 0.33 },
      "right-halo": { opacity: 0.33 },
      "left-bolt": { opacity: left },
      "right-bolt": { opacity: right },
      lens: { rx: 17, ry: 12 },
    },
  });
  const actions = {
    discharge: sequence(1900, [
      [0.18, { bones: { core: { scaleX: 1.05, scaleY: 0.88 } }, parts: { lens: { ry: 3 } } }],
      [0.32, spark(-6, 1, 0)],
      [0.5, spark(4, 0.65, 1)],
      [0.7, spark(0, 1, 1)],
      [0.83, move("core", -4)],
    ]),
    idle: action(2200, true, [
      { bones: { core: { y: -4 }, "rotor-left": { rotate: -12 }, "rotor-right": { rotate: 12 } } },
      { bones: { core: { y: 4 }, "rotor-left": { rotate: 9 }, "rotor-right": { rotate: -9 } } },
    ]),
    wave: action(450, false, [{}, move("arm-right", -45)]),
    happy: action(500, false, [{}, move("core", -10)]),
    rest: action(900, false, [{}, move("root", 12)]),
    dance: action(350, true, [move("arm-left", -45), move("arm-right", 45)]),
  };
  return skinBase(
    "drone",
    b,
    parts,
    actions,
    {
      root: "root",
      head: "eye",
      torso: "core",
      hands: ["arm-left", "arm-right"],
      eyes: ["pupil"],
    },
    "focused",
    "Stores a charge in each rotor. Releases them one at a time.",
    "discharge",
    { curiosity: 90, patience: 85, playfulness: 35 },
  );
};

const makeWorm = () => {
  const b = [
    bone("root", null, 80, 91, -15, 15),
    bone("body", "root", 0, 0, -24, 24),
    bone("mid", "body", -27, 7, -35, 35),
    bone("tail", "mid", -26, 6, -40, 40),
    bone("head", "body", 30, -2, -35, 35),
  ];
  const parts = [
    e("body-shape", "body", 0, 0, 35, 18, "#dc8b9f"),
    e("mid-shape", "mid", -4, 1, 26, 16, "#e69aab"),
    e("tail-shape", "tail", -3, 2, 22, 13, "#ce748d"),
    p("sprout", "head", "M3 -18Q-16 -24 -12 -37Q0 -36 4 -25Q8 -40 21 -35Q19 -24 3 -18Z", "#88bd76"),
    e("head-shape", "head", 8, -3, 22, 20, "#eda9b3"),
    e("cheek", "head", 5, 3, 5, 3, "#df7587"),
    p("dots", "mid", "M-17 -6L-12 1L-7 -6L-12 -13Z M0 -7L4 0L8 -7L4 -14Z", "#ffdaaf"),
    e("eye-left", "head", 13, -7, 2.5, 3.5, "#303342"),
    e("eye-right", "head", 25, -7, 2.5, 3.5, "#303342"),
    p("smile", "head", "M12 5 Q19 12 26 4", "none", { stroke: "#9f5369", "stroke-width": 2 }),
  ];
  const actions = {
    idle: action(700, true, [move("mid", -20), move("tail", 25)]),
    wave: action(450, false, [{}, move("head", -26)]),
    happy: action(500, false, [{}, move("body", -18)]),
    rest: action(800, false, [{}, move("body", 18)]),
    dance: sequence(1450, [
      [0.18, move("head", -25)],
      [0.36, { bones: { head: { rotate: 8 }, body: { rotate: -14 }, mid: { rotate: 22 } } }],
      [0.56, { bones: { mid: { rotate: 29 }, tail: { rotate: -29 } } }],
      [0.8, move("tail", 27)],
    ]),
  };
  return skinBase(
    "worm",
    b,
    parts,
    actions,
    {
      root: "root",
      head: "head",
      torso: "body",
      tail: ["mid", "tail"],
      eyes: ["eye-left", "eye-right"],
    },
    "playful",
    "Wiggles from nose to tail",
    "dance",
    { playfulness: 95, confidence: 55 },
  );
};

const makeRobot = () => {
  const b = [
    bone("root", null, 80, 94, -10, 10),
    bone("body", "root", 0, 0, -12, 12),
    bone("head", "body", 0, -34, -25, 25),
    bone("antenna", "head", 0, -19, -40, 40),
    bone("arm-left", "body", -25, -3, -70, 70),
    bone("arm-right", "body", 25, -3, -70, 70),
    bone("leg-left", "body", -12, 24, -35, 35),
    bone("leg-right", "body", 12, 24, -35, 35),
  ];
  for (const joint of b) joint.travel = 42;
  const parts = [
    r("body-shape", "body", -23, -18, 46, 43, "#6585a5", { rx: 2 }),
    r("console", "body", -14, -5, 28, 14, "#2b435a"),
    r("light", "body", -10, 0, 9, 4, "#e8c56f"),
    r("switch", "body", 4, 0, 5, 4, "#8ce6d0"),
    r("head-shape", "head", -24, -20, 48, 38, "#8eb7ca", { rx: 2 }),
    r("screen", "head", -17, -14, 34, 24, "#293c50", { rx: 1 }),
    r("eye-left", "head", -11, -6, 6, 7, "#8ce6d0", { rx: 0 }),
    r("eye-right", "head", 5, -6, 6, 7, "#8ce6d0", { rx: 0 }),
    r("mouth", "head", -5, 4, 10, 3, "#8ce6d0", { rx: 1 }),
    r("antenna-stick", "antenna", -2, -12, 4, 15, "#d4ab62", { rx: 1 }),
    c("antenna-tip", "antenna", 0, -15, 4, "#e38e76"),
    r("arm-left-shape", "arm-left", -7, 0, 14, 24, "#7899b2", { rx: 1 }),
    r("arm-right-shape", "arm-right", -7, 0, 14, 24, "#7899b2", { rx: 1 }),
    r("leg-left-shape", "leg-left", -7, 0, 14, 19, "#40566c", { rx: 1 }),
    r("leg-right-shape", "leg-right", -7, 0, 14, 19, "#40566c", { rx: 1 }),
    p("bed", "body", "M-56 -11H-51L-44 -2H-12V11H-54Z", "#e59543", { opacity: 0 }),
    r("grille", "body", -18, 14, 36, 5, "#344963"),
    p("cab", "head", "M-25 16V-17Q-25 -22 -19 -22H10L28 4V16Z", "#e59543", { opacity: 0 }),
    p("window", "head", "M-18 -16H7L21 3H-18Z", "#213851", { opacity: 0 }),
    p("shine", "head", "M-14 -12H-4L-12 -4H-16Z", "#97dae2", { opacity: 0 }),
    r("stripe", "head", -22, 12, 44, 4, "#f5bd5a"),
    ...["left", "right"].flatMap((side, i) => {
      const leg = "leg-" + side,
        arm = "arm-" + side;
      return [
        r(side + "-fender", arm, -10, -4, 20, 28, "#e59543", { rx: 5 }),
        r(side + "-lamp", arm, -7, 1, 14, 6, i ? "#fff2ad" : "#ff695d"),
        c(side + "-tire", leg, 0, 10, 11, "#192433"),
        c(side + "-rim", leg, 0, 10, 6, "#b3ccda"),
        r(side + "-axle", leg, -2, 6, 4, 8, "#334860"),
      ];
    }),
  ];
  // The head becomes the cab. Legs slide out as wheels under the fenders.
  const truck = (x, angle) => ({
    bones: {
      root: { x },
      head: { x: 14, y: 21, scaleY: 0.84 },
      antenna: { scaleY: 0.24, rotate: -30 },
      "arm-left": { x: -13, y: 5, scaleX: 1.7 },
      "arm-right": { x: 16, y: 5, scaleX: 1.6 },
      "leg-left": { x: -22, y: -2, rotate: angle },
      "leg-right": { x: 22, y: -2, rotate: angle },
    },
    parts: {
      "body-shape": { x: -47, y: 2, width: 94, height: 26 },
      grille: { x: -46, width: 98, y: 21 },
      console: { x: -36, y: 5, width: 62, height: 10 },
      light: { x: -20, y: 7 },
      switch: { x: -8, y: 7 },
      "antenna-tip": { opacity: 0 },
      "antenna-stick": { opacity: 0 },
      "head-shape": { opacity: 0 },
      screen: { opacity: 0 },
      mouth: { opacity: 0 },
      cab: { opacity: 1 },
      window: { opacity: 1 },
      shine: { opacity: 1 },
      bed: { opacity: 1 },
      "eye-left": { opacity: 0 },
      "eye-right": { opacity: 0 },
      "leg-left-shape": { opacity: 0 },
      "leg-right-shape": { opacity: 0 },
    },
  });
  const tuck = {
    bones: {
      head: { y: 11 },
      antenna: { rotate: -35 },
      "arm-left": { rotate: 48 },
      "arm-right": { rotate: -48 },
    },
  };
  const actions = {
    "truck-mode": sequence(3200, [
      [0.14, tuck],
      [0.32, truck(-6, 0)],
      [0.46, truck(-12, -13)],
      [0.68, truck(13, 18)],
      [0.78, truck(7, 0)],
      [0.9, tuck],
    ]),
    idle: action(1350, true, [move("antenna", -12), move("antenna", 12)]),
    wave: action(450, false, [{}, move("arm-right", -65)]),
    happy: action(500, false, [{}, move("root", -8)]),
    rest: action(800, false, [{}, move("head", 18)]),
    dance: action(450, true, [move("arm-left", -60), move("arm-right", 60)]),
  };
  return skinBase(
    "robot",
    b,
    parts,
    actions,
    {
      root: "root",
      head: "head",
      torso: "body",
      hands: ["arm-left", "arm-right"],
      feet: ["leg-left", "leg-right"],
    },
    "helpful",
    "Folds into a pickup to make a delivery, then stands back up.",
    "truck-mode",
    { patience: 90, playfulness: 45 },
  );
};

// Original drawings based on Lewis Carroll's 1865 book, not a screen adaptation.
function makeRabbit() {
  const snow = "#fff7e5",
    shadow = "#dccdc4",
    ink = "#2c263c",
    pink = "#ed9c88",
    teal = "#1d7574",
    gold = "#ecaf46";
  const joints = [
    { ...bone("root", null, 79, 108, -15, 15), travel: 16 },
    bone("body", "root", 0, 0, -16, 16),
    bone("foot-left", "body", -12, 21, -30, 30),
    bone("foot-right", "body", 12, 21, -30, 30),
    bone("ear-left", "body", -13, -49, -35, 35),
    bone("ear-right", "body", 13, -49, -35, 35),
    bone("head", "body", 0, -38, -25, 25),
    bone("sleeve", "body", -18, -4, -45, 60),
    bone("paw", "body", 19, -4, -90, 30),
    bone("watch", "paw", 13, 3, -55, 90),
  ];
  const art = [
    c("cotton-tail", "body", -22, 10, 10, shadow),
    p("coat", "body", "M-19 -14 Q0 -24 19 -14 L25 18 Q0 30 -25 18 Z", teal),
    p("bib", "body", "M-12 -15 L12 -15 L5 13 L0 18 L-5 13 Z", snow),
    p(
      "lapels",
      "body",
      "M-19 -13 L-8 -16 L-3 12 L-17 -2 L-11 -5 Z M19 -13 L8 -16 L3 12 L17 -2 L11 -5 Z",
      "#51b7a7",
    ),
    p("bow", "body", "M-12 -10 L0 -6 L12 -10 L11 0 L0 -4 L-11 0 Z", "#d9523f"),
    c("knot", "body", 0, -5, 3.5, "#ff8062"),
    c("button", "body", 0, 6, 2, gold),
    e("shoe-left", "foot-left", -3, 2, 12, 6, snow),
    e("shoe-right", "foot-right", 3, 2, 12, 6, snow),
    e("head-shape", "head", 0, 0, 30, 24, snow),
    e("cheeks", "head", 0, 10, 32, 15, snow),
    p("tuft", "head", "M-9 -20 L-9 -29 L-2 -24 L5 -31 L7 -20 Z", snow),
    e("eye-left", "head", -11, -2, 3.5, 5, ink),
    e("eye-right", "head", 11, -2, 3.5, 5, ink),
    p("brows", "head", "M-18 -11 Q-13 -16 -8 -13 M8 -14 Q12 -18 17 -13", "none", {
      stroke: ink,
      "stroke-width": 1.6,
    }),
    p("nose", "head", "M-4 5 Q0 3 4 5 L0 9 Z", "#b75354"),
    p("mouth", "head", "M-5 11 Q-2 14 0 9 Q2 14 5 11", "none", {
      stroke: ink,
      "stroke-width": 1.2,
    }),
    p("glass", "head", "M2 0 A10 10 0 1 0 22 0 A10 10 0 1 0 2 0 Z", "none", {
      stroke: "#b97630",
      "stroke-width": 1.7,
    }),
    p("chain", "head", "M22 1 Q37 21 18 27", "none", { stroke: gold, "stroke-width": 1.3 }),
    p("sleeve-shape", "sleeve", "M-3 -3 Q-18 0 -8 18 L3 15 L5 1 Z", "#155454"),
    e("paw-left", "sleeve", -3, 17, 6, 6, snow),
    p("cuff", "paw", "M0 -5 L12 -3 L12 8 L-2 7 Z", "#155454"),
    e("paw-right", "paw", 12, 3, 6, 6, snow),
    p("loop", "watch", "M-4 4 A4 4 0 1 0 4 4 A4 4 0 1 0 -4 4 Z", "none", {
      stroke: gold,
      "stroke-width": 2,
    }),
    c("case", "watch", 0, 18, 13, "#b87528"),
    c("rim", "watch", 0, 17, 12, gold),
    c("dial", "watch", 0, 17, 9.5, "#fff5d4"),
    p("hands", "watch", "M0 10 L0 17 L6 19", "none", { stroke: ink, "stroke-width": 1.6 }),
    c("pin", "watch", 0, 17, 1.4, ink),
  ];
  for (const side of ["left", "right"]) {
    const id = "ear-" + side,
      sign = side === "left" ? -1 : 1;
    art.push(
      p(
        id + "-fur",
        id,
        `M-8 5 Q${-15 + sign * 9} -39 ${sign * 13} -45 Q${15 + sign * 10} -46 8 4 Z`,
        snow,
      ),
      p(
        id + "-inner",
        id,
        `M-4 -4 Q${-6 + sign * 9} -35 ${sign * 13} -39 Q${7 + sign * 10} -39 4 -4 Z`,
        pink,
      ),
    );
  }
  const actions = {
    idle: action(2400, true, [
      move("ear-left", -7),
      { bones: { head: { rotate: 3 }, "ear-left": { rotate: 8 }, watch: { rotate: 15 } } },
    ]),
    wave: action(750, false, [{}, move("sleeve", 55)]),
    happy: action(680, false, [
      {},
      { bones: { root: { y: -11 }, "ear-left": { rotate: -18 }, "ear-right": { rotate: 18 } } },
    ]),
    dance: action(890, true, [move("body", -9), move("body", 9)]),
    rest: action(2500, false, [{}, move("head", -18)]),
    "check-time": {
      duration: 2100,
      smooth: true,
      repeat: false,
      frames: [
        { at: 0, pose: {} },
        {
          at: 0.24,
          pose: {
            bones: {
              paw: { rotate: -83 },
              watch: { rotate: 62 },
              head: { rotate: 14 },
              "ear-right": { rotate: 21 },
            },
          },
        },
        {
          at: 0.53,
          pose: {
            bones: {
              paw: { rotate: -78 },
              watch: { rotate: 87 },
              head: { rotate: 22 },
              "foot-left": { rotate: 24 },
            },
          },
        },
        {
          at: 0.72,
          pose: {
            bones: {
              root: { y: -10 },
              paw: { rotate: -47 },
              watch: { rotate: 36 },
              head: { rotate: -6 },
              "ear-left": { rotate: -16 },
              "ear-right": { rotate: 16 },
            },
          },
        },
        { at: 1, pose: {} },
      ],
    },
  };
  return skinBase(
    "white-rabbit",
    joints,
    art,
    actions,
    {
      root: "root",
      torso: "body",
      head: "head",
      feet: ["foot-left", "foot-right"],
      hands: ["sleeve", "paw"],
      eyes: ["eye-left", "eye-right"],
    },
    "anxious",
    "Checks his watch, taps a foot and leaps when he sees the time.",
    "check-time",
    {
      patience: 12,
      curiosity: 68,
      sensitivity: 90,
      confidence: 35,
      playfulness: 32,
      friendliness: 64,
      ego: 23,
    },
  );
}

function makeCheshire() {
  const skin = makeCat();
  const colors = {
    "#d98958": "#257b83",
    "#e8a46f": "#55b9ae",
    "#aa512e": "#135061",
    "#b85b31": "#154a62",
    "#f1b597": "#e9b663",
    "#da8650": "#25858a",
    "#ac5834": "#174c5d",
    "#f7d3a9": "#adedd0",
    "#f5d0a9": "#b1ecd0",
  };
  for (const part of skin.parts) part.attrs.fill = colors[part.attrs.fill] ?? part.attrs.fill;
  skin.parts.push(
    p("grin", "head", "M-9 6 Q8 12 25 6 Q10 30 -9 6 Z", "#fffae4", {
      stroke: "#113443",
      "stroke-width": 1.3,
    }),
    p("teeth", "head", "M-2 8 L0 14 M4 9 L5 17 M11 9 L11 17 M18 8 L17 14", "none", {
      stroke: "#427174",
      "stroke-width": 0.9,
    }),
    p(
      "tail-bands",
      "tail",
      "M-11 -8 L-16 3 L-23 -1 L-18 -11 Z M-27 -15 L-36 -15 L-37 -21 L-28 -20 Z",
      "#143f56",
    ),
  );
  const fade = (eyes) => ({
    parts: Object.fromEntries(
      skin.parts
        .filter((part) => !["grin", "teeth", ...eyes].includes(part.id))
        .map((part) => [part.id, { opacity: 0 }]),
    ),
  });
  const glint = fade(skin.bodyRoles.eyes);
  skin.actions["last-grin"] = {
    duration: 3400,
    smooth: true,
    line: "You can still see my grin through that screen, can’t you?",
    repeat: false,
    frames: [
      { at: 0, pose: {} },
      { at: 0.28, pose: glint },
      { at: 0.45, pose: fade([]) },
      { at: 0.68, pose: fade([]) },
      { at: 0.78, pose: glint },
      { at: 1, pose: {} },
    ],
  };
  return skinBase(
    "cheshire-cat",
    skin.bones,
    skin.parts,
    skin.actions,
    skin.bodyRoles,
    "playful",
    "Disappears a little at a time. The grin goes last.",
    "last-grin",
    {
      patience: 88,
      curiosity: 91,
      sensitivity: 24,
      confidence: 96,
      playfulness: 94,
      friendliness: 46,
      ego: 78,
    },
  );
}

const makers = {
  "white-rabbit": makeRabbit,
  "cheshire-cat": makeCheshire,
  cat: makeCat,
  bird: makeBird,
  ghost: makeGhost,
  drone: makeDrone,
  worm: makeWorm,
  robot: makeRobot,
};
export function makeBody(id) {
  if (!Object.hasOwn(makers, id)) throw new TypeError("Unknown starter body.");
  return makers[id]();
}

export const starters = [...bodies, ...presets];
export const makeStarter = (id) => (Object.hasOwn(makers, id) ? makeBody(id) : makeSkin(id));
