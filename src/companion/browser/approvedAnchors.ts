import type { PetAnchor } from "../core/types.js";

export function readApprovedAnchors(
  entries: readonly { id: string; element: HTMLElement }[],
): PetAnchor[] {
  return entries.flatMap(({ id, element }) => {
    const rect = element.getBoundingClientRect();
    if (!id || rect.width <= 0 || rect.height <= 0) return [];
    return [{ id, point: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } }];
  });
}
