export interface HeldMotionFrame {
  turn: number;
  arm: number;
  knee: number;
  stretch: number;
}

export interface HeldReleaseMotion {
  angle: number;
  angularVelocity: number;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** A small damped spring, driven by pointer velocity. It never moves the host. */
export function createHeldMotion(paint: (frame: HeldMotionFrame | null) => void) {
  let active = false;
  let frame: number | null = null;
  let lastPoint = { x: 0, y: 0, at: 0 };
  let lastFrame = 0;
  let lastInput = 0;
  let vx = 0;
  let vy = 0;
  let previousDirection: number | null = null;
  let turnSum = 0;
  let turn = 0;
  let speed = 0;
  let limb = 0;
  let stretch = 0;
  let releaseTurn = 0;
  let releaseVelocity = 0;

  function tick(now: number) {
    frame = null;
    if (!active) return;
    // Small substeps keep the spring stable on slow frames and fast displays.
    let remaining = clamp((now - lastFrame) / 1000, 0, 0.05);
    lastFrame = now;
    if (now - lastInput > 90) {
      const drag = Math.exp(-remaining * 12);
      vx *= drag;
      vy *= drag;
    }
    const target = turnSum + clamp(vx * 18, -55, 55);
    while (remaining > 0) {
      const dt = Math.min(remaining, 1 / 120);
      speed += ((target - turn) * 100 - speed * 15) * dt;
      speed = clamp(speed, -900, 900);
      turn += speed * dt;
      releaseTurn = turn;
      releaseVelocity = speed;
      limb += (clamp(-vx * 11 - speed * 0.045, -42, 42) - limb) * (1 - Math.exp(-dt * 12));
      stretch += (clamp(vy * 0.035, -0.08, 0.1) - stretch) * (1 - Math.exp(-dt * 12));
      remaining -= dt;
    }
    paint({ turn, arm: limb, knee: clamp(-limb + Math.abs(vy) * 5, -28, 50), stretch });
    if (
      now - lastInput < 180 ||
      Math.abs(speed) > 0.2 ||
      Math.abs(target - turn) > 0.1 ||
      Math.abs(limb) > 0.1 ||
      Math.abs(stretch) > 0.001
    )
      frame = requestAnimationFrame(tick);
  }

  function stop() {
    active = false;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    paint(null);
  }

  return {
    start(x: number, y: number) {
      stop();
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      active = true;
      lastFrame = lastInput = performance.now();
      lastPoint = { x, y, at: lastInput };
      vx = vy = turnSum = turn = speed = limb = stretch = releaseTurn = releaseVelocity = 0;
      previousDirection = null;
      paint({ turn: 0, arm: 0, knee: 0, stretch: 0 });
    },
    move(x: number, y: number) {
      if (!active || !Number.isFinite(x) || !Number.isFinite(y)) return;
      const now = performance.now();
      const dt = clamp(now - lastPoint.at, 8, 80);
      const nextX = clamp((x - lastPoint.x) / dt, -6, 6);
      const nextY = clamp((y - lastPoint.y) / dt, -6, 6);
      if (now - lastInput > 160) previousDirection = null;
      if (Math.hypot(nextX, nextY) > 0.3) {
        const direction = Math.atan2(nextY, nextX);
        if (previousDirection !== null) {
          const delta = Math.atan2(
            Math.sin(direction - previousDirection),
            Math.cos(direction - previousDirection),
          );
          // Ignore abrupt reversals. A curved gesture, not a noisy zigzag, adds spin.
          if (Math.abs(delta) < Math.PI / 2)
            turnSum = clamp(turnSum + (delta * 180) / Math.PI, -720, 720);
        }
        previousDirection = direction;
      }
      vx = vx * 0.3 + nextX * 0.7;
      vy = vy * 0.3 + nextY * 0.7;
      lastInput = now;
      lastPoint = { x, y, at: now };
      if (frame === null) {
        lastFrame = now;
        frame = requestAnimationFrame(tick);
      }
    },
    getReleaseMotion() {
      return {
        angle: clamp(releaseTurn, -55, 55),
        angularVelocity: clamp(releaseVelocity, -360, 360),
      } satisfies HeldReleaseMotion;
    },
    stop,
  };
}
