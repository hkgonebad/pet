import type { MountedPet } from "./mount.js";
import type { Skin } from "./skin.js";
export interface WebPet extends HTMLElement {
  skin: Skin | undefined;
  readonly pet: MountedPet | undefined;
}
export function definePetElement(name?: string): CustomElementConstructor;
