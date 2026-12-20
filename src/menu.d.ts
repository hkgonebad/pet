import type { PetController } from "./behavior.js";
/** Uses native popovers where available. Returns cleanup. */
export function bindPetMenu(
  handle: HTMLElement | SVGElement,
  pet: PetController,
  options?: {
    trigger?: HTMLElement;
    actions?: () => readonly string[];
    play?: (action: string) => boolean | undefined;
    items?: () => readonly { label: string; run: () => void; disabled?: boolean }[];
    onOpenChange?: (open: boolean) => void;
  },
): () => void;
