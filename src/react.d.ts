import type { RefObject } from "react";
import type { PetController, PetState, Phase } from "./behavior.js";
import type { BehaviorSettings } from "./settings.js";
export function usePet(options: {
  appearances: string[];
  storageKey: string;
  behavior?: BehaviorSettings;
  phase?: Phase;
  suspended?: boolean;
}): { pet: PetController; state: PetState; shellRef: RefObject<HTMLDivElement | null> };

export function Pet(
  props: import("./mount.js").MountOptions & {
    className?: string;
    onReady?: (pet: import("./mount.js").MountedPet) => void;
  },
): import("react").ReactElement;
