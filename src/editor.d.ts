import type { Skin } from "./skin.js";
export function polygonPath(
  points: ReadonlyArray<readonly [number, number]>,
  mirrorX?: boolean,
): string;
export function blankSkin(): Skin;
export function removeJoint(skin: Skin, id: string): Skin;
export function addJoint(skin: Skin, parent: string, id: string, shape?: "ellipse" | "rect"): Skin;
export function countFields(value: unknown): number;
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
  duration?: number;
  pixelated?: boolean;
}): Skin;
