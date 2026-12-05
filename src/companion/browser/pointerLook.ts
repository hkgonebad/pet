import type { PetRect } from "../core/types.js";

interface PointerLookOptions {
  canLook(): boolean;
  getRect(): PetRect;
  paint(x: number, y: number, wave: boolean): void;
  clear(): void;
}

// A short look, then a rest. No pointer history or page content is retained.
export function createPointerLook(options: PointerLookOptions) {
  let frame: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let point: { x: number; y: number } | null = null;
  let nextLookAt = 0;
  let active = false;
  let destroyed = false;

  function stop() {
    if (frame !== null) cancelAnimationFrame(frame);
    if (timer !== null) clearTimeout(timer);
    frame = null;
    timer = null;
    point = null;
    if (active) options.clear();
    active = false;
  }

  function paint() {
    frame = null;
    if (!point || !options.canLook()) {
      stop();
      return;
    }
    const rect = options.getRect();
    const dx = point.x - rect.x - rect.width / 2;
    const dy = point.y - rect.y - rect.height / 2;
    const distance = Math.hypot(dx, dy);
    if (distance > 420) {
      stop();
      return;
    }
    if (!active) {
      if (performance.now() < nextLookAt || distance > 280) return;
      active = true;
      nextLookAt = performance.now() + 8500;
      timer = setTimeout(stop, 3200);
    }
    const clamp = (value: number) => Math.max(-1, Math.min(1, value));
    options.paint(clamp(dx / 120), clamp(dy / 120), distance < 110);
  }

  return {
    move(event: Pick<PointerEvent, "clientX" | "clientY" | "pointerType" | "buttons">) {
      if (destroyed) return;
      if (event.pointerType === "touch" || event.buttons || !options.canLook()) {
        stop();
        return;
      }
      if (!active && performance.now() < nextLookAt) return;
      point = { x: event.clientX, y: event.clientY };
      if (frame === null) frame = requestAnimationFrame(paint);
    },
    stop,
    destroy() {
      destroyed = true;
      stop();
    },
  };
}
