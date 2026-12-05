import type { PetRect } from "../core/types.js";

export type PeekSide = "top" | "right" | "bottom" | "left";

export function peekPoint(
  side: PeekSide,
  landing: { x: number; y: number },
  size: Pick<PetRect, "width" | "height">,
  viewport: { width: number; height: number },
): { x: number; y: number } {
  // Reveal the face, not just the tip of the tissue. Keep the rest behind the edge.
  const visibleX = size.width * 0.7;
  const visibleY = size.height * 0.7;
  switch (side) {
    case "top":
      return { x: landing.x, y: visibleY - size.height };
    case "bottom":
      return { x: landing.x, y: viewport.height - visibleY };
    case "left":
      return { x: visibleX - size.width, y: landing.y };
    case "right":
      return { x: viewport.width - visibleX, y: landing.y };
  }
}
