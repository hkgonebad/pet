export interface SpriteSettings {
  name: string;
  side?: "left" | "right";
  avatar: {
    src: string;
    columns: number;
    frameWidth: number;
    frameHeight: number;
    frames: Record<"idle" | "greeting" | "thinking" | "talking", number>;
  };
}
export function readConfig(value: unknown): Required<SpriteSettings>;
