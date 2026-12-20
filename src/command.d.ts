import type { PetCommand } from "./rig.js";
import type { Skin } from "./skin.js";
export interface GestureOptions {
  name?: string;
  aliases?: Record<string, readonly string[]>;
}
export function commandFromText(text: string, skin: Skin, options?: GestureOptions): PetCommand;
export function createGestures(
  pet: {
    getAvailableActions(): string[];
    command(command: PetCommand): boolean;
  },
  options?: GestureOptions,
): {
  actions(): string[];
  play(action: string): boolean;
  match(text: string): string | undefined;
  replay(): boolean;
  clear(): void;
};
export function readCommand(skin: Skin, command: unknown): PetCommand;
export function getControls(value: unknown): {
  bones: (Skin["bones"][number] & { fields: string[] })[];
  parts: { id: string; bone: string; shape: string; fields: string[] }[];
  actions: string[];
  expressions: string[];
  outfits: string[];
};
