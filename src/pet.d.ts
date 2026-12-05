import type { PetController, Phase } from "./behavior.js";
import type { BehaviorSettings } from "./settings.js";

export { createPet } from "./mount.js";
export function mountPet(
  target: HTMLElement,
  settings: unknown,
  options?: {
    onOpen?: () => void;
    behavior?: BehaviorSettings;
  },
): Omit<PetController, "setPhase"> & {
  setPhase(phase: Phase | "greeting"): void;
  hide(): void;
  show(): void;
  focus(): void;
  destroy(): void;
};
