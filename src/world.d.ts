import type { Insets, PetController } from "./behavior.js";

type Viewport = { width: number; height: number; insets?: Insets; margin?: number };
export type Rect = { x: number; y: number; width: number; height: number };
export type Place = {
  id: string;
  kind?: "card" | "form" | "obstacle" | "image" | "sidebar" | "footer";
  reaction?: "wave" | "inspect";
  message?: string;
  rect: Rect;
};
export type PlaceEntry = Omit<Place, "rect"> & { element: HTMLElement };
export type WorldRules = {
  gravity: number;
  bounce: number;
  friction: number;
  maxSpeed: number;
  throwSpeed: number;
  snapDistance: number;
};
export interface PetWorld {
  reactAt?(id: string): void;
  stop(): void;
  getEnvironment(): Place[];
  observe(entries: PlaceEntry[]): () => void;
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
export function snapToCard(
  body: Rect,
  places: Place[],
  snapDistance: number,
  limits?: { top: number; bottom: number },
): { id: string; x: number; y: number } | undefined;
export function placeNearDrop(rect: Rect, places: Place[]): Place | undefined;
export function stepThrow(
  body: Rect,
  velocity: { x: number; y: number },
  seconds: number,
  view: Viewport,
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
    getViewport: () => Viewport;
    rules?: Partial<WorldRules>;
    place?: (point: { x: number; y: number }) => boolean;
    onBusy?: (busy: boolean) => void;
    onChange?: (event: { motion: string; place: string | null }) => void;
  },
): PetWorld;
export function watchPlaces(world: PetWorld, entries: PlaceEntry[]): () => void;
