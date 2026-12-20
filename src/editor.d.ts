import type { Skin } from "./skin.js";
export function polygonPath(
  points: ReadonlyArray<readonly [number, number]>,
  mirrorX?: boolean,
): string;
export function blankSkin(): Skin;
export function removeJoint(skin: Skin, id: string): Skin;
export function addJoint(skin: Skin, parent: string, id: string, shape?: "ellipse" | "rect"): Skin;
export function addEffect(
  skin: Skin,
  parent: string,
  move: string,
  frame: number,
  effect: "spark" | "bolt" | "pulse",
): Skin;
export function countFields(value: unknown): number;
export function saveMove(
  skin: Skin,
  name: string,
  clip: Skin["actions"][string],
  options?: { replace?: boolean; signature?: boolean },
): Skin;
export function setSignature(skin: Skin, name: string): Skin;
export function imageSkin(
  name: string,
  width: number,
  height: number,
  parts: Skin["parts"],
  bones?: Skin["bones"],
): Skin;
export function spriteSkin(options: {
  name?: string;
  href: string;
  width?: number;
  height?: number;
  columns?: number;
  rows?: number;
  frames?: number[];
  /** Sheet 0 is href. Extra sheets start at 1 and use the same display size. */
  extraSheets?: { href: string; columns: number; rows: number }[];
  moves?: Record<
    string,
    | number
    | number[]
    | {
        frames: number[];
        sheet?: number;
        duration?: number;
        repeat?: boolean;
      }
  >;
  duration?: number;
  pixelated?: boolean;
}): Skin;
