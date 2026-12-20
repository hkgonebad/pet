import { bounds } from "./bounds.js";

// Pick a visible edge using host-supplied bounds only. No page content is read.
export function hidingEdge(box, places, view) {
  const { width: w, height: h, x, y } = box;
  const limits = bounds(box, view);
  let best,
    distance = Math.max(w, h) * 2;
  function add(edge, left, top, id) {
    if (left < limits.left || top < limits.top || left > limits.right || top > limits.bottom)
      return;
    const d = Math.hypot(left - x, top - y);
    if (d > distance) return;
    distance = d;
    best = { edge, x: left - x, y: top - y, id };
  }
  for (const { id, rect, kind } of places) {
    if (!kind || kind === "obstacle") continue;
    const right = rect.x + rect.width,
      bottom = rect.y + rect.height;
    if (rect.height >= h) {
      const top = Math.max(rect.y, Math.min(y, bottom - h));
      add("right", rect.x - w, top, id);
      add("left", right, top, id);
    }
    if (rect.width >= w) {
      const left = Math.max(rect.x, Math.min(x, right - w));
      add("bottom", left, rect.y - h, id);
      add("top", left, bottom, id);
    }
  }
  if (best) return best;
  return x - limits.left < limits.right - x
    ? { edge: "left", x: limits.left - x, y: 0, id: null }
    : { edge: "right", x: limits.right - x, y: 0, id: null };
}

const masks = {
  right: "inset(0 100% 0 0)",
  left: "inset(0 0 0 100%)",
  top: "inset(100% 0 0 0)",
  bottom: "inset(0 0 100% 0)",
};
const turns = { turn: "rotate(18deg)", lift: "translateY(-12%)", swish: "skewX(-12deg)" };

export function bindWardrobe(pet, art, world, viewport, tracks) {
  const view = art.ownerDocument.defaultView;
  let active;
  function cancel(caught = false) {
    if (!active) return;
    const { animation, clip, appearance } = active;
    active = undefined;
    animation?.cancel();
    if (clip) {
      if (pet.getState().action === clip) pet.clearAction();
      if (pet.getState().appearance === appearance)
        pet.command({ outfit: appearance === "default" ? null : appearance });
    }
    if (caught) {
      const move = ["shy", "wink", "wave"].find((id) => pet.getActions().includes(id));
      if (move) pet.act(move);
    }
  }
  const busy = (s) =>
    s.hidden || s.paused || s.dragging || s.suspended || s.phase !== "idle" || s.reducedMotion;
  async function change(names, target) {
    const state = pet.getState();
    if (target === undefined) {
      const choices = names.filter((n) => n !== state.appearance);
      target = choices[Math.floor(Math.random() * choices.length)];
    }
    if (!names.includes(target) || target === state.appearance || active) return false;
    if (state.hidden || state.dragging || state.suspended || state.paused || state.phase !== "idle")
      return false;
    if (state.reducedMotion || typeof art.animate !== "function") {
      pet.setAppearance(target, false);
      return true;
    }
    world.stop();
    pet.clearAction();
    const box = art.getBoundingClientRect();
    const { edge, x, y, id } = hidingEdge(box, world.getEnvironment(), viewport());
    const dx = edge === "left" ? -box.width : edge === "right" ? box.width : 0;
    const dy = edge === "top" ? -box.height : edge === "bottom" ? box.height : 0;
    const frame = (fraction, hidden, turn = "") => ({
      transform: `translate(${x * fraction + dx * hidden}px,${y * fraction + dy * hidden}px) ${turn}`,
      clipPath: hidden
        ? masks[edge].replace("100%", Math.round(100 * hidden) + "%")
        : "inset(0 0 0 0)",
      opacity: hidden === 1 ? 0 : 1,
    });
    const run = { appearance: state.appearance, position: state.position, side: state.side };
    active = run;
    const current = tracks?.[state.appearance],
      next = tracks?.[target];
    async function step(track, key, frames, duration) {
      if (active !== run) return false;
      const action = track?.[key];
      if (action && pet.getActions().includes(action)) {
        run.clip = action;
        pet.command({ action, duration, ...(track.useSheet ? { outfit: null } : {}) });
      } else if (run.clip) {
        if (pet.getState().action === run.clip) pet.clearAction();
        run.clip = undefined;
        pet.command({ outfit: run.appearance === "default" ? null : run.appearance });
      }
      if (active !== run) return false;
      const old = run.animation;
      const animation = art.animate(frames, { duration, easing: "ease-in-out", fill: "forwards" });
      run.animation = animation;
      old?.cancel();
      try {
        await animation.finished;
      } catch (error) {
        if (error.name !== "AbortError") throw error;
        return false;
      }
      return active === run;
    }
    const home = frame(0, 0),
      near = frame(1, 0),
      hidden = frame(1, 1);
    const tilt = (track) =>
      frame(1, 0, Object.hasOwn(turns, track?.move) ? turns[track.move] : turns.turn);
    try {
      if (!(await step(current, "walk", [home, near], 300))) return false;
      if (!(await step(current, "start", [near, tilt(current), near], 240))) return false;
      if (!(await step(current, "hide", [near, hidden], 300))) return false;
      // Both the outgoing and incoming looks are fully clipped at the swap.
      run.appearance = target;
      pet.setAppearance(target, false);
      if (!(await step(next, "cover", [hidden, hidden], 100))) return false;
      if (!(await step(next, "peek", [hidden, frame(1, 0.55), frame(1, 0.55)], 320))) return false;
      if (!(await step(next, "start", [frame(1, 0.55), near, tilt(next), near], 300))) return false;
      if (!(await step(next, "walk", [near, home], 300))) return false;
      if (id) world.reactAt(id);
      return true;
    } finally {
      if (active === run) cancel();
    }
  }
  const stop = () => cancel();
  const caught = () => cancel(true);
  const events = ["resize", "scroll", "popstate", "hashchange", "focusin", "blur"];
  const unsubscribe = pet.subscribe(() => {
    const s = pet.getState();
    if (
      active &&
      (busy(s) ||
        s.position !== active.position ||
        s.side !== active.side ||
        s.appearance !== active.appearance ||
        (s.action && s.action !== active.clip))
    )
      stop();
  });
  for (const event of events) view.addEventListener(event, stop, true);
  art.parentElement.addEventListener("pointerdown", caught, true);
  return {
    change,
    cancel: stop,
    destroy() {
      stop();
      unsubscribe();
      for (const event of events) view.removeEventListener(event, stop, true);
      art.parentElement.removeEventListener("pointerdown", caught, true);
    },
  };
}
