import type { PetController, PetState, Phase } from "./behavior.js";
import type { BehaviorSettings } from "./settings.js";

export interface InlinePetOptions {
  appearances?: string[];
  behavior?: BehaviorSettings;
  phase?: Phase;
  suspended?: boolean;
}

export function useInlinePet(options?: InlinePetOptions): { pet: PetController; state: PetState };
