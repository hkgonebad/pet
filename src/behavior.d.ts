export type Phase = "idle" | "thinking" | "talking";

import type { BehaviorSettings } from "./settings.js";
export type Action = string;
export type Point = { x: number; y: number };
export type Insets = Partial<Record<"top" | "bottom" | "left" | "right", number>>;
export type PetState = Readonly<{
  phase: Phase;
  action: Action | null;
  actionVersion: number;
  actionDuration: number | null;
  mood: string;
  auto: boolean;
  energy: number;
  comfort: number;
  reason: string;
  source: string | null;
  settling: boolean;
  paused: boolean;
  hidden: boolean;
  reducedMotion: boolean;
  suspended: boolean;
  appearance: string;
  side: "left" | "right";
  position: Point | null;
  dragging: boolean;
  feelings: Readonly<{
    energy: number;
    comfort: number;
    trust: number;
    boredom: number;
    annoyance: number;
  }>;
}>;
export interface PetController {
  surprise(): boolean;
  setAuto(value: boolean): void;
  settle(): void;
  setBehavior(settings: BehaviorSettings): void;
  getSnapshot(): PetState;
  getState(): PetState;
  getAvailableActions(): string[];
  getPersonality(): Required<NonNullable<BehaviorSettings["personality"]>>;
  getInteractionMemory(): string[];
  getServerSnapshot(): PetState;
  subscribe(listener: () => void): () => void;
  start(): void;
  stop(): void;
  act(action: Action, duration?: number): boolean;
  playClip(action: Action, duration: number, repeat?: boolean): boolean;
  clearAction(): void;
  getActions(): string[];
  setClips(value?: Record<string, { duration: number; repeat: boolean }>): void;
  setAppearances(next: string[]): void;
  hover(zone: string): void;
  point(x: number, y: number): void;
  leave(): void;
  tap(): void;
  feel(name: string): boolean;
  event(name: string): boolean;
  setPhase(phase: Phase): void;
  setPaused(value: boolean): void;
  setReducedMotion(value: boolean): void;
  suspend(value: boolean): void;
  setHidden(value: boolean): void;
  setAppearance(value: string, wave?: boolean): void;
  dock(side: "left" | "right"): void;
  place(point: Point): void;
  drag(value: boolean): void;
}
export const actions: readonly Action[];
export function createPetState(appearances?: string[], settings?: BehaviorSettings): PetController;
export function clampPosition(
  point: Point,
  box: { width: number; height: number },
  viewport: { width: number; height: number; insets?: Insets },
): Point;
export function bindPet(
  shell: HTMLElement,
  handle: HTMLElement,
  art: HTMLElement,
  pet: PetController,
  options?: { world?: import("./world.js").PetWorld; insets?: () => Insets },
): () => void;
