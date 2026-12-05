interface Point {
  x: number;
  y: number;
}

// The caller owns cancellation and safe-area checks for the whole activity.
export function movePet(
  from: Point,
  to: Point,
  duration: number,
  signal: AbortSignal,
  paint: (point: Point) => boolean,
  onProgress?: (point: Point, progress: number) => void,
  startImmediately = false,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let frame: number | null = null;
    let settled = false;
    const start = performance.now();
    const cleanup = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      signal.removeEventListener("abort", abort);
    };
    const abort = () => {
      if (settled) return;
      fail(new DOMException("Movement stopped", "AbortError"));
    };
    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    const step = (now: number) => {
      frame = null;
      if (settled) return;
      if (signal.aborted) {
        abort();
        return;
      }
      const progress = Math.min(1, Math.max(0, (now - start) / duration));
      const eased = progress * progress * (3 - 2 * progress);
      try {
        const point = { x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased };
        if (!paint(point)) {
          fail(new Error("Movement path is blocked."));
          return;
        }
        onProgress?.(point, progress);
      } catch (error) {
        fail(error);
        return;
      }
      if (settled) return;
      if (progress === 1) {
        settled = true;
        cleanup();
        resolve();
      } else frame = requestAnimationFrame(step);
    };
    if (signal.aborted) {
      abort();
      return;
    }
    if (![from.x, from.y, to.x, to.y, duration].every(Number.isFinite) || duration <= 0) {
      fail(new Error("Movement needs finite positions and a positive duration."));
      return;
    }
    signal.addEventListener("abort", abort, { once: true });
    if (startImmediately) step(performance.now());
    else frame = requestAnimationFrame(step);
  });
}
