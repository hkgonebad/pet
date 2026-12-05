import type { PetController } from "./behavior.js";
import type { Pose, Skin } from "./skin.js";
export type PetCommand = {
  action?: string;
  expression?: string | null;
  outfit?: string | null;
  pose?: Pose | null;
  reset?: boolean;
};
export type Rig = {
  element: SVGSVGElement;
  skin: Skin;
  command(command: PetCommand): boolean;
  destroy(): void;
};
export function mountRig(
  target: HTMLElement | SVGElement,
  value: unknown,
  options?: {
    pet?: PetController;
    label?: string;
    interactive?: boolean;
    onPoint?: (point: { part: string; bone: string; zone: string; near: number }) => void;
  },
): Rig;
export function commandFromText(text: string, skin: Skin): PetCommand;
