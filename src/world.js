const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const defaults = {
  gravity: 1400,
  bounce: 0.25,
  friction: 4,
  maxSpeed: 2200,
  throwSpeed: 250,
  snapDistance: 48,
};
export function readWorldRules(value = {}) {
  const limits = {
    gravity: [0, 5000],
    bounce: [0, 0.85],
    friction: [0.1, 20],
    maxSpeed: [100, 5000],
    throwSpeed: [0, 2000],
    snapDistance: [0, 150],
  };
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new TypeError("Invalid world rules.");
  for (const [key, n] of Object.entries(value))
    if (
      !Object.hasOwn(limits, key) ||
      !Number.isFinite(n) ||
      n < limits[key][0] ||
      n > limits[key][1]
    )
      throw new TypeError(`Invalid world rule: ${key}`);
  return { ...defaults, ...value };
}
export function readPlaces(value) {
  if (!Array.isArray(value) || value.length > 64)
    throw new TypeError("Use up to 64 declared page places.");
  const ids = new Set();
  return value.map((p) => {
    if (
      !p ||
      typeof p.id !== "string" ||
      !p.id ||
      p.id.length > 80 ||
      ids.has(p.id) ||
      !["card", "form", "obstacle"].includes(p.kind) ||
      !p.rect ||
      ![p.rect.x, p.rect.y, p.rect.width, p.rect.height].every(Number.isFinite) ||
      p.rect.width <= 0 ||
      p.rect.height <= 0
    )
      throw new TypeError("Invalid page place.");
    ids.add(p.id);
    return {
      id: p.id,
      kind: p.kind,
      rect: { x: p.rect.x, y: p.rect.y, width: p.rect.width, height: p.rect.height },
    };
  });
}
const overlap = (a, b) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
const fit = (p, box, view) => ({
  x: clamp(p.x, 0, Math.max(0, view.width - box.width)),
  y: clamp(p.y, 0, Math.max(0, view.height - box.height)),
});

/** Bounded time steps prevent fast throws crossing a thin platform in one frame. */
export function stepThrow(body, velocity, seconds, view, rules, places = []) {
  let p = { x: body.x, y: body.y, width: body.width, height: body.height },
    v = { ...velocity },
    landed = null;
  let remaining = clamp(seconds, 0, 0.05);
  while (remaining > 0) {
    const dt = Math.min(remaining, 1 / 240);
    remaining -= dt;
    v.y += rules.gravity * dt;
    v.x *= Math.exp(-rules.friction * dt);
    const next = fit({ x: p.x + v.x * dt, y: p.y + v.y * dt }, p, view);
    if ((next.x === 0 && v.x < 0) || (next.x === Math.max(0, view.width - p.width) && v.x > 0))
      v.x *= -rules.bounce;
    if (next.y === 0 && v.y < 0) v.y *= -rules.bounce;
    if (next.y === Math.max(0, view.height - p.height) && v.y > 0) {
      v.y = Math.abs(v.y) < 90 ? 0 : -v.y * rules.bounce;
      landed = "viewport";
    }
    for (const place of places) {
      const r = place.rect;
      if (
        place.kind === "card" &&
        r.y >= p.height &&
        v.y >= 0 &&
        p.y + p.height <= r.y + 1 &&
        next.y + p.height >= r.y &&
        next.x + p.width > r.x &&
        next.x < r.x + r.width
      ) {
        next.y = r.y - p.height;
        v.y = 0;
        landed = place.id;
      }
      if (place.kind !== "card" && overlap({ ...p, ...next }, r)) {
        next.x = p.x;
        next.y = p.y;
        v = { x: 0, y: 0 };
        landed = place.id;
      }
    }
    p = { ...p, ...next };
  }
  return { position: { x: p.x, y: p.y }, velocity: v, landed };
}

/** Receives only host-declared rectangles. Never reads page text or form values. */
export function createPetWorld(pet, { getBody, getViewport, rules = {}, onChange = () => {} }) {
  let settings = readWorldRules(rules),
    places = [],
    frame = 0,
    last = 0,
    started = 0,
    velocity = { x: 0, y: 0 },
    samples = [],
    destroyed = false;
  const busy = new Set();
  const canMove = () => {
    const s = pet.getSnapshot();
    return (
      !destroyed &&
      busy.size === 0 &&
      !s.paused &&
      !s.reducedMotion &&
      !s.hidden &&
      !s.suspended &&
      s.phase === "idle"
    );
  };
  function stop() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    velocity = { x: 0, y: 0 };
  }
  function report(motion, place = null) {
    onChange({ motion, place });
  }
  function settle() {
    if (!canMove()) return;
    const box = getBody(),
      view = getViewport();
    let best = null,
      gap = Infinity;
    for (const p of places) {
      const r = p.rect,
        d = Math.abs(box.y + box.height - r.y);
      if (
        p.kind === "card" &&
        d <= settings.snapDistance &&
        r.y >= box.height &&
        box.x + box.width > r.x &&
        box.x < r.x + r.width &&
        d < gap
      ) {
        best = p;
        gap = d;
      }
    }
    if (best) {
      pet.place(fit({ x: box.x, y: best.rect.y - box.height }, box, view));
      pet.event("world.card");
      report("perched", best.id);
    } else {
      const nearby = places.find(
        (p) =>
          p.kind === "form" &&
          overlap(
            { x: box.x - 32, y: box.y - 32, width: box.width + 64, height: box.height + 64 },
            p.rect,
          ),
      );
      pet.event(nearby ? "world.form" : "world.drop");
      report("rest", nearby?.id || null);
    }
  }
  function tick(now) {
    frame = 0;
    if (!canMove()) return;
    const box = getBody(),
      next = stepThrow(box, velocity, (now - last) / 1000, getViewport(), settings, places);
    last = now;
    velocity = next.velocity;
    pet.place(next.position);
    if ((Math.hypot(velocity.x, velocity.y) < 35 && next.landed) || now - started > 5000) {
      pet.event("world.land");
      report("landed", next.landed);
      return;
    }
    frame = requestAnimationFrame(tick);
  }
  const unsubscribe = pet.subscribe(() => {
    if (!canMove() || (frame && pet.getSnapshot().position === null)) stop();
  });
  return {
    setRules(value) {
      settings = readWorldRules(value);
      stop();
    },
    setPlaces(value) {
      places = readPlaces(value);
      stop();
    },
    setBusy(value, reason = "host") {
      if (typeof reason !== "string" || !reason || reason.length > 80)
        throw new TypeError("Use a short busy reason.");
      if (value) busy.add(reason);
      else busy.delete(reason);
      if (busy.size) {
        stop();
        report("busy");
      }
    },
    begin(x, y) {
      stop();
      samples = [{ x, y, at: performance.now() }];
      report("held");
    },
    move(x, y) {
      const now = performance.now();
      samples.push({ x, y, at: now });
      samples = samples.filter((s) => now - s.at <= 120).slice(-12);
    },
    end(x, y, cancelled = false) {
      stop();
      if (cancelled || !canMove()) {
        report("rest");
        return;
      }
      const now = performance.now(),
        first = samples.find((s) => now - s.at <= 120),
        dt = first ? (now - first.at) / 1000 : 0;
      velocity =
        dt > 0
          ? {
              x: clamp((x - first.x) / dt, -settings.maxSpeed, settings.maxSpeed),
              y: clamp((y - first.y) / dt, -settings.maxSpeed, settings.maxSpeed),
            }
          : { x: 0, y: 0 };
      if (Math.hypot(velocity.x, velocity.y) < settings.throwSpeed) {
        settle();
        return;
      }
      pet.event("world.throw");
      report("thrown");
      last = started = now;
      frame = requestAnimationFrame(tick);
    },
    refresh() {
      stop();
      const box = getBody();
      if (pet.getSnapshot().position) pet.place(fit(box, box, getViewport()));
    },
    settle,
    destroy() {
      stop();
      destroyed = true;
      unsubscribe();
    },
  };
}

/** Track only elements the host supplies; callers refresh entries when routes change. */
export function watchPlaces(world, entries) {
  let frame = 0,
    alive = true;
  const measure = () => {
    frame = 0;
    const view = { width: innerWidth, height: innerHeight };
    world.setPlaces(
      entries.flatMap(({ id, kind, element }) => {
        const r = element.getBoundingClientRect();
        return element.isConnected &&
          r.width > 0 &&
          r.height > 0 &&
          r.bottom > 0 &&
          r.top < view.height &&
          r.right > 0 &&
          r.left < view.width &&
          getComputedStyle(element).visibility !== "hidden"
          ? [{ id, kind, rect: { x: r.x, y: r.y, width: r.width, height: r.height } }]
          : [];
      }),
    );
    world.refresh();
  };
  const queue = () => {
    if (!frame) frame = requestAnimationFrame(measure);
  };
  const focus = () =>
    queueMicrotask(() => {
      if (alive)
        world.setBusy(
          entries.some((p) => p.kind === "form" && p.element.contains(document.activeElement)),
          "form",
        );
    });
  const observer = new ResizeObserver(queue);
  for (const { element } of entries) observer.observe(element);
  window.addEventListener("scroll", queue, { passive: true, capture: true });
  window.addEventListener("resize", queue);
  document.addEventListener("focusin", focus);
  document.addEventListener("focusout", focus);
  measure();
  focus();
  return () => {
    alive = false;
    cancelAnimationFrame(frame);
    observer.disconnect();
    window.removeEventListener("scroll", queue, true);
    window.removeEventListener("resize", queue);
    document.removeEventListener("focusin", focus);
    document.removeEventListener("focusout", focus);
    world.setPlaces([]);
    world.setBusy(false, "form");
  };
}
