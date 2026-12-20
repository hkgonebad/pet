import type { Skin } from "./skin.js";
export const bodies: { id: string; name: string; role: string }[];
export function makeBody(id: string): Skin;

export const starters: typeof bodies;
export function makeStarter(id?: string): Skin;
