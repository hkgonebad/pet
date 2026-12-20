export type BehaviorSettings = {
  personality?: Partial<
    Record<
      | "curiosity"
      | "confidence"
      | "patience"
      | "friendliness"
      | "ego"
      | "playfulness"
      | "sensitivity",
      number
    >
  >;
  memory?: { rememberInteractions?: boolean; forgetAfterMinutes?: number };
  feelingChanges?: Record<
    string,
    Partial<Record<"energy" | "comfort" | "trust" | "annoyance" | "boredom", number>>
  >;
  idleMood?: string;
  actions?: Record<
    string,
    { mood: string; durationMs: number; holdMs?: number; energy?: number; comfort?: number }
  >;
  events?: Record<string, string>;
  hover?: Record<string, string>;
  regions?: { name: string; left: number; top: number; right: number; bottom: number }[];
  idleAfterMs?: number;
  idleAction?: string;
  idleActions?: {
    action: string;
    weight?: number;
    cooldownMs?: number;
    minEnergy?: number;
    maxEnergy?: number;
    minComfort?: number;
  }[];
  idleJitterMs?: number;
  hoverDelayMs?: number;
  tapAction?: string;
  repeatTapAction?: string;
  repeatTapCount?: number;
  repeatTapWindowMs?: number;
};
export function readBehavior(value?: unknown): Required<BehaviorSettings>;
