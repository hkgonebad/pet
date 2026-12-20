import type { RefObject } from "react";
import type { InlinePetOptions, useInlinePet } from "./inline.js";

export function usePet(
  options: InlinePetOptions & { appearances: string[]; storageKey: string },
): ReturnType<typeof useInlinePet> & { shellRef: RefObject<HTMLDivElement | null> };

export function Pet(
  props: import("./mount.js").MountOptions & {
    className?: string;
    onReady?: (pet: import("./mount.js").MountedPet) => void;
  },
): import("react").ReactElement;
