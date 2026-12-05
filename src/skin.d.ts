import type { BehaviorSettings } from "./settings.js";
export type PartAttrs = Record<string, string | number>;
export type Pose = {
  bones?: Record<
    string,
    { rotate?: number; x?: number; y?: number; scaleX?: number; scaleY?: number }
  >;
  parts?: Record<string, PartAttrs>;
};
export type Skin = {
  bodyRoles?: {
    root?: string;
    head?: string;
    torso?: string;
    hands?: string[];
    feet?: string[];
    tail?: string[];
    eyes?: string[];
  };
  behavior?: BehaviorSettings;
  nature?: { mood: string; traits: string; signature: string; source: string };
  world?: Partial<import("./world.js").WorldRules>;
  version: 1;
  id: string;
  name: string;
  credit: { author: string; license: string; source: string };
  width: number;
  height: number;
  bones: {
    id: string;
    parent: string | null;
    x: number;
    y: number;
    min: number;
    max: number;
    travel?: number;
    scaleX?: number;
    scaleY?: number;
  }[];
  parts: {
    id: string;
    bone: string;
    shape: "rect" | "circle" | "ellipse" | "path" | "image" | "sprite";
    attrs: PartAttrs;
  }[];
  actions: Record<
    string,
    { duration: number; repeat: boolean; frames: { at: number; pose: Pose }[] }
  >;
  expressions: Record<string, Pose>;
  outfits: Record<string, Pose>;
};
export function readSkin(value: unknown): Skin;
export function readPose(skin: Skin, value: unknown): Required<Pose>;
export function readPartAttrs(shape: string, value: unknown): PartAttrs;
export function sampleAction(skin: Skin, name: string, progress: number): Required<Pose>;
