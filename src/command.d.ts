import type { PetCommand } from "./rig.js";
import type { Skin } from "./skin.js";
export function readCommand(skin: Skin, command: unknown): PetCommand;
export function getControls(value: unknown): {
  bones: (Skin["bones"][number] & { fields: string[] })[];
  parts: { id: string; bone: string; shape: string; fields: string[] }[];
  actions: string[];
  expressions: string[];
  outfits: string[];
};
