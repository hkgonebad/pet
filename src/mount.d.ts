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
  storageKey?: string;
  insets?: () => import("./behavior.js").Insets;
  gestures?: import("./command.js").GestureOptions;
  wardrobe?: Record<
    string,
    {
      move?: "turn" | "lift" | "swish";
      useSheet?: boolean;
      start?: string;
      peek?: string;
      hide?: string;
      walk?: string;
      cover?: string;
    }
  >;
  menuItems?: () => readonly { label: string; run: () => void; disabled?: boolean }[];
  onMenuChange?: (open: boolean) => void;
}
export interface MountedPet extends PetController {
  readonly element: HTMLDivElement;
  readonly gestures: ReturnType<typeof import("./command.js").createGestures>;
  changeOutfit(name?: string): Promise<boolean>;
  cancelChange(): void;
  setBusy(value: boolean, reason?: string): void;
  command(command: PetCommand): boolean;
  setSkin(skin?: Skin, behavior?: BehaviorSettings): void;
  getCapabilities(): ReturnType<typeof import("./command.js").getControls>;
  getEnvironment(): Place[];
  setPlaces(places: Place[]): void;
  observe(entries: import("./world.js").PlaceEntry[]): () => void;
  show(): void;
  hide(): void;
  destroy(): void;
}
export function createPet(target: HTMLElement, options?: MountOptions): MountedPet;
