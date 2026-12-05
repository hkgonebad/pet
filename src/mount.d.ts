import type { PetController } from "./behavior.js";
import type { PetCommand } from "./rig.js";
import type { BehaviorSettings } from "./settings.js";
import type { Skin } from "./skin.js";
import type { Place } from "./world.js";
export interface MountOptions {
  skin?: Skin;
  behavior?: BehaviorSettings;
  side?: "left" | "right";
  onOpen?: () => void;
}
export interface MountedPet extends PetController {
  readonly element: HTMLDivElement;
  command(command: PetCommand): boolean;
  setSkin(skin?: Skin, behavior?: BehaviorSettings): void;
  setPlaces(places: Place[]): void;
  show(): void;
  hide(): void;
  destroy(): void;
}
export function createPet(target: HTMLElement, options?: MountOptions): MountedPet;
