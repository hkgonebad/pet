import type { Skin } from "./skin.js";
export const presets: { id: string; name: string; role: string; palette: number }[];
export function makeSkin(presetId?: string): Skin;
