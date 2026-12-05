import type { PetController } from "./behavior.js";
export type Rect = { x: number; y: number; width: number; height: number };
export type Place = { id: string; kind: "card" | "form" | "obstacle"; rect: Rect };
export type WorldRules = {
  gravity: number;
  bounce: number;
  friction: number;
  maxSpeed: number;
  throwSpeed: number;
  snapDistance: number;
};
export interface PetWorld {
  setRules(value: Partial<WorldRules>): void;
  setPlaces(value: Place[]): void;
  setBusy(value: boolean, reason?: string): void;
  begin(x: number, y: number): void;
  move(x: number, y: number): void;
  end(x: number, y: number, cancelled?: boolean): void;
  refresh(): void;
  settle(): void;
  destroy(): void;
}
export function readWorldRules(value?: Partial<WorldRules>): WorldRules;
export function readPlaces(value: unknown): Place[];
export function stepThrow(
  body: Rect,
  velocity: { x: number; y: number },
  seconds: number,
  view: { width: number; height: number },
  rules: WorldRules,
  places?: Place[],
): {
  position: { x: number; y: number };
  velocity: { x: number; y: number };
  landed: string | null;
};
export function createPetWorld(
  pet: PetController,
  options: {
    getBody: () => Rect;
    getViewport: () => { width: number; height: number };
    rules?: Partial<WorldRules>;
    onChange?: (event: { motion: string; place: string | null }) => void;
  },
): PetWorld;
export function watchPlaces(
  world: PetWorld,
  entries: { id: string; kind: Place["kind"]; element: HTMLElement }[],
): () => void;
