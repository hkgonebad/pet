import type { PetExpression, PetPhase, PetPose } from "../core/types.js";

export interface LocalActivity {
  id: string;
  label: string;
  detail: string;
  pose: PetPose;
  durationMs: number;
  auto: boolean;
  faces: readonly { expression: PetExpression; durationMs: number }[];
}

// One allowlist for the Play menu and occasional local gestures. No AI calls.
const activityPlans: readonly Omit<LocalActivity, "durationMs">[] = [
  {
    id: "wave",
    label: "Wave hello",
    detail: "A little hand wave.",
    pose: "happy",
    auto: true,
    faces: [
      { expression: "curious", durationMs: 400 },
      { expression: "happy", durationMs: 1100 },
      { expression: "wink", durationMs: 500 },
      { expression: "happy", durationMs: 400 },
    ],
  },
  {
    id: "stretch",
    label: "Big stretch",
    detail: "Arms up. Toes out.",
    pose: "idle",
    auto: true,
    faces: [
      { expression: "sleepy", durationMs: 600 },
      { expression: "sleep", durationMs: 1400 },
      { expression: "happy", durationMs: 800 },
    ],
  },
  {
    id: "shuffle",
    label: "Pixel shuffle",
    detail: "A quick two-foot dance.",
    pose: "happy",
    auto: false,
    faces: [
      { expression: "happy", durationMs: 1600 },
      { expression: "wink", durationMs: 500 },
      { expression: "happy", durationMs: 1100 },
    ],
  },
  {
    id: "inspect",
    label: "Look closer",
    detail: "A tiny lens. Pure curiosity.",
    pose: "thinking",
    auto: true,
    faces: [
      { expression: "curious", durationMs: 1000 },
      { expression: "thinking", durationMs: 1000 },
      { expression: "happy", durationMs: 800 },
    ],
  },
  {
    id: "wipe",
    label: "Wipe a speck",
    detail: "Clean my own little face.",
    pose: "idle",
    auto: true,
    faces: [
      { expression: "surprised", durationMs: 500 },
      { expression: "blink", durationMs: 1500 },
      { expression: "happy", durationMs: 1000 },
    ],
  },
  {
    id: "victory",
    label: "Tiny victory",
    detail: "A happy hop, just for fun.",
    pose: "happy",
    auto: false,
    faces: [
      { expression: "happy", durationMs: 1700 },
      { expression: "wink", durationMs: 700 },
    ],
  },
  {
    id: "bashful",
    label: "Who, me?",
    detail: "A shy look, a foot shuffle, then a little wave.",
    pose: "idle",
    auto: true,
    faces: [
      { expression: "curious", durationMs: 600 },
      { expression: "shy", durationMs: 1700 },
      { expression: "happy", durationMs: 900 },
    ],
  },
  {
    id: "double-take",
    label: "Wait, what?",
    detail: "Look twice, hands up, then relax. Just a playful reaction.",
    pose: "idle",
    auto: false,
    faces: [
      { expression: "curious", durationMs: 650 },
      { expression: "surprised", durationMs: 900 },
      { expression: "thinking", durationMs: 650 },
      { expression: "happy", durationMs: 800 },
    ],
  },
  {
    id: "skeptical",
    label: "Not impressed",
    detail: "A pretend side-eye, a head shake, then a cheeky wink.",
    pose: "idle",
    auto: false,
    faces: [
      { expression: "skeptical", durationMs: 1800 },
      { expression: "wink", durationMs: 600 },
      { expression: "happy", durationMs: 600 },
    ],
  },
  {
    id: "doze",
    label: "Tiny doze",
    detail: "Heavy eyes, a sleepy head dip, then a bright-eyed wake-up.",
    pose: "idle",
    auto: true,
    faces: [
      { expression: "sleepy", durationMs: 700 },
      { expression: "sleep", durationMs: 1500 },
      { expression: "surprised", durationMs: 350 },
      { expression: "happy", durationMs: 650 },
    ],
  },
];

export const localActivities: readonly LocalActivity[] = activityPlans.map((activity) => ({
  ...activity,
  durationMs: activity.faces.reduce((total, face) => total + face.durationMs, 0),
}));

export const automaticActivities = localActivities.filter((activity) => activity.auto);

export function pickLocalActivity(
  phase: PetPhase,
  lastId: string | undefined,
  random: number,
): LocalActivity | undefined {
  if (phase === "loading" || phase === "running" || phase === "error") return;
  const choices = localActivities.filter((activity) => activity.auto && activity.id !== lastId);
  const sample = Number.isFinite(random) ? Math.max(0, Math.min(0.999999, random)) : 0;
  return choices[Math.floor(sample * choices.length)];
}
