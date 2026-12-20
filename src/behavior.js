import { readBehavior } from "./settings.js";

const firstFeelings = Object.freeze({
  energy: 75,
  comfort: 70,
  trust: 50,
  boredom: 0,
  annoyance: 0,
});
export const actions = ["wave", "happy", "dance", "shy", "look", "rest"];

export function clampPosition(point, box, viewport) {
  const { top = 0, right = 0, bottom = 0, left = 0 } = viewport.insets ?? {};
  const maxX = Math.max(8, viewport.width - box.width - 8 - right);
  const maxY = Math.max(8, viewport.height - box.height - 8 - bottom);
  return {
    x: Math.min(maxX, Math.max(8 + left, point.x)),
    y: Math.min(maxY, Math.max(8 + top, point.y)),
  };
}

export function createPetState(appearances = ["default"], settings = {}) {
  if (
    !Array.isArray(appearances) ||
    !appearances.length ||
    appearances.some((x) => typeof x !== "string" || !x)
  )
    throw new TypeError("Pet appearances are required.");
  appearances = [...appearances];
  let behavior = readBehavior(settings);
  let clips;
  let state = Object.freeze({
    phase: "idle",
    action: null,
    actionVersion: 0,
    actionDuration: null,
    mood: behavior.idleMood,
    auto: true,
    energy: firstFeelings.energy,
    comfort: firstFeelings.comfort,
    reason: "Ready",
    source: null,
    settling: false,
    paused: false,
    hidden: false,
    reducedMotion: false,
    suspended: false,
    appearance: appearances[0],
    side: "right",
    position: null,
    dragging: false,
    feelings: firstFeelings,
  });
  const initial = state;
  const listeners = new Set();
  let timer;
  let idleTimer;
  let moodTimer;
  let lastAction = null;
  const played = new Map();
  const bound = (n) => Math.max(0, Math.min(100, n));
  let personality = behavior.personality;
  let started = false;
  let lastZone = "";
  let hoverUntil = 0;
  let clickCount = 0;
  let clickUntil = 0;
  const interactions = [];
  function remember(kind) {
    if (!behavior.memory.rememberInteractions) return;
    const now = Date.now(),
      cutoff = now - behavior.memory.forgetAfterMinutes * 60000;
    while (interactions.length && interactions[0].at < cutoff) interactions.shift();
    interactions.push({ kind, at: now });
    if (interactions.length > 64) interactions.shift();
  }
  function update(patch) {
    // Keep the original energy and comfort fields in sync for existing hosts.
    if (patch.feelings || patch.energy !== undefined || patch.comfort !== undefined) {
      const feelings = { ...state.feelings, ...patch.feelings };
      for (const key of ["energy", "comfort"]) {
        feelings[key] = patch[key] = bound(patch[key] ?? feelings[key]);
      }
      patch.feelings = Object.freeze(feelings);
    }
    if (Object.entries(patch).every(([key, value]) => Object.is(state[key], value))) return;
    state = Object.freeze({ ...state, ...patch });
    for (const listener of listeners) listener();
  }
  const canInteract = () =>
    started &&
    !state.paused &&
    !state.suspended &&
    !state.hidden &&
    state.phase === "idle" &&
    !state.dragging;
  const canReact = () => canInteract() && !state.reducedMotion;
  function clearTimers() {
    clearTimeout(timer);
    clearTimeout(idleTimer);
    clearTimeout(moodTimer);
  }
  function idle() {
    clearTimeout(idleTimer);
    if (canReact() && state.auto && !state.action && !state.settling && behavior.idleAfterMs > 0)
      idleTimer = setTimeout(
        () => {
          update({ feelings: { ...state.feelings, boredom: bound(state.feelings.boredom + 5) } });
          if (!surprise("idle")) idle();
        },
        behavior.idleAfterMs + Math.random() * behavior.idleJitterMs,
      );
  }
  function surprise(source = "choice") {
    if (!canReact()) return false;
    const choices = behavior.idleActions.length
      ? behavior.idleActions
      : [{ action: behavior.idleAction, weight: 1 }];
    let available = choices.filter(
      (choice) =>
        (!clips || Object.hasOwn(clips, choice.action)) &&
        Date.now() - (played.get(choice.action) ?? -Infinity) >= (choice.cooldownMs || 0) &&
        state.energy >= (choice.minEnergy || 0) &&
        state.energy <= (choice.maxEnergy ?? 100) &&
        state.comfort >= (choice.minComfort || 0),
    );
    const interest =
      personality.playfulness +
      personality.curiosity +
      (state.feelings.trust - firstFeelings.trust) +
      state.feelings.boredom -
      state.feelings.annoyance;
    const weight = (item) => {
      const preference =
        item.action === "rest"
          ? 200 - interest
          : item.action === "look"
            ? 2 * personality.curiosity
            : interest;
      return item.weight * Math.max(0.1, preference / 100);
    };
    if (available.some((choice) => choice.action !== lastAction))
      available = available.filter((choice) => choice.action !== lastAction);
    if (!available.length) return false;
    let pick = Math.random() * available.reduce((sum, choice) => sum + weight(choice), 0);
    const choice =
      available.find((item) => {
        pick -= weight(item);
        return pick < 0;
      }) || available.at(-1);
    return act(choice.action, undefined, source);
  }
  function nextFeelings(source, reaction = {}) {
    const changes = Object.hasOwn(behavior.feelingChanges, source)
      ? behavior.feelingChanges[source]
      : {};
    const repeat = source === "repeat-tap";
    const trust =
      source === "tap"
        ? Math.round(personality.friendliness / 10)
        : repeat
          ? -3
          : source.startsWith("touch:")
            ? 2
            : 0;
    const annoyance = repeat
      ? 3 +
        Math.round((personality.sensitivity + 100 - personality.patience + personality.ego) / 12)
      : -5;
    const { feelings } = state;
    return {
      energy: bound(feelings.energy + (changes.energy ?? reaction.energy ?? 0)),
      comfort: bound(feelings.comfort + (changes.comfort ?? reaction.comfort ?? 0)),
      trust: bound(feelings.trust + (changes.trust ?? trust)),
      annoyance: bound(feelings.annoyance + (changes.annoyance ?? annoyance)),
      boredom:
        changes.boredom !== undefined
          ? bound(feelings.boredom + changes.boredom)
          : source === "idle"
            ? feelings.boredom
            : 0,
    };
  }
  function act(action, duration, source = "action", clip) {
    if (clips && !Object.hasOwn(clips, action)) return false;
    const rule = Object.hasOwn(behavior.actions, action) ? behavior.actions[action] : undefined;
    clip ??= clips && Object.hasOwn(clips, action) ? clips[action] : undefined;
    if (!rule && !clip) throw new TypeError("Unknown pet action.");
    duration ??= rule?.durationMs ?? clip?.duration;
    if (!Number.isFinite(duration) || duration < 100 || duration > 60000)
      throw new TypeError("Action duration must be 100 to 60000 ms.");
    if (!canReact()) return false;
    clearTimers();
    const reaction = rule ?? { mood: state.mood };
    lastAction = action;
    remember(source);
    played.set(action, Date.now());
    update({
      action,
      actionVersion: state.actionVersion + 1,
      actionDuration: duration,
      mood: reaction.mood,
      source,
      reason: source,
      settling: false,
      feelings: nextFeelings(source, reaction),
    });
    if (clip?.repeat && source === "action") return true;
    timer = setTimeout(() => {
      const holding = (reaction.holdMs || 0) > 0;
      update({
        action: null,
        actionDuration: null,
        source: null,
        settling: holding,
        mood: holding ? reaction.mood : behavior.idleMood,
        feelings: { ...state.feelings, boredom: bound(state.feelings.boredom + 1) },
      });
      if (holding)
        moodTimer = setTimeout(() => {
          update({
            mood: behavior.idleMood,
            settling: false,
            comfort: bound(
              state.comfort + (state.comfort < 70 ? Math.min(10, 70 - state.comfort) : 0),
            ),
            reason: "Settled",
          });
          idle();
        }, reaction.holdMs);
      else idle();
    }, duration);
    return true;
  }
  function resetReaction() {
    clearTimers();
    update({
      action: null,
      actionDuration: null,
      source: null,
      settling: false,
      mood: state.phase === "idle" ? behavior.idleMood : "busy",
    });
    idle();
  }
  const getState = () => state;
  const getActions = () => Object.keys(clips ?? behavior.actions);
  return {
    getSnapshot: getState,
    getState,
    getAvailableActions: getActions,
    getInteractionMemory: () =>
      interactions
        .filter((item) => item.at >= Date.now() - behavior.memory.forgetAfterMinutes * 60000)
        .map(({ kind }) => kind),
    getPersonality: () => ({ ...personality }),
    getServerSnapshot: () => initial,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start() {
      if (started) return;
      started = true;
      resetReaction();
    },
    stop() {
      started = false;
      clearTimers();
      interactions.length = 0;
    },
    act: (action, duration) => act(action, duration),
    playClip(action, duration, repeat = false) {
      return act(action, duration, "action", { duration, repeat });
    },
    clearAction: resetReaction,
    getActions,
    setClips(value) {
      clips = value;
      resetReaction();
    },
    setAppearances(next) {
      if (!Array.isArray(next) || !next.length || next.some((x) => typeof x !== "string" || !x))
        throw new TypeError("Pet appearances are required.");
      appearances = [...next];
      if (!appearances.includes(state.appearance)) update({ appearance: appearances[0] });
    },
    surprise: () => surprise(),
    setAuto(auto) {
      update({ auto: Boolean(auto) });
      if (!state.auto && state.source === "idle") resetReaction();
      else idle();
    },
    settle() {
      interactions.length = 0;
      update({ reason: "Reset", feelings: firstFeelings });
      clickCount = 0;
      clickUntil = 0;
      resetReaction();
    },
    setBehavior(settings) {
      const next = readBehavior(settings);
      behavior = next;
      personality = next.personality;
      interactions.length = 0;
      played.clear();
      lastAction = null;
      update({ reason: "Ready", feelings: firstFeelings });
      lastZone = "";
      hoverUntil = 0;
      clickCount = 0;
      clickUntil = 0;
      resetReaction();
    },
    hover(zone) {
      if (!Object.hasOwn(behavior.hover, zone) || !canReact()) return;
      if (lastZone === zone || Date.now() < hoverUntil) return;
      lastZone = zone;
      hoverUntil = Date.now() + behavior.hoverDelayMs * (1.5 - personality.confidence / 100);
      // Touch should not interrupt a chosen move or a reaction that is still settling.
      if (state.action || state.settling) return;
      act(behavior.hover[zone], undefined, `touch:${zone}`);
    },
    point(x, y) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const region = behavior.regions.find(
        (r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom,
      );
      if (region) this.hover(region.name);
      else this.leave();
    },
    leave() {
      lastZone = "";
    },
    tap() {
      if (!canReact()) return;
      if (Date.now() > clickUntil) clickCount = 0;
      clickUntil = Date.now() + behavior.repeatTapWindowMs;
      clickCount++;
      act(
        clickCount >= behavior.repeatTapCount ? behavior.repeatTapAction : behavior.tapAction,
        undefined,
        clickCount >= behavior.repeatTapCount ? "repeat-tap" : "tap",
      );
    },
    feel(name) {
      if (
        typeof name !== "string" ||
        !Object.hasOwn(behavior.feelingChanges, name) ||
        !canInteract()
      )
        return false;
      remember(name);
      update({ feelings: nextFeelings(name) });
      return true;
    },
    event(name) {
      if (typeof name !== "string" || !Object.hasOwn(behavior.events, name)) return false;
      if (
        name === "world.land" &&
        state.reason === "world.throw" &&
        (state.action || state.settling)
      )
        return false;
      return act(behavior.events[name], undefined, name);
    },
    setPhase(phase) {
      if (!["idle", "thinking", "talking"].includes(phase))
        throw new TypeError("Unknown chat phase.");
      if (state.phase === phase) return;
      update({ phase });
      resetReaction();
    },
    setPaused(paused) {
      if (state.paused === Boolean(paused)) return;
      update({ paused: Boolean(paused) });
      resetReaction();
    },
    setReducedMotion(reducedMotion) {
      if (state.reducedMotion === Boolean(reducedMotion)) return;
      update({ reducedMotion: Boolean(reducedMotion) });
      resetReaction();
    },
    suspend(suspended) {
      if (state.suspended === Boolean(suspended)) return;
      update({ suspended: Boolean(suspended) });
      resetReaction();
    },
    setHidden(hidden) {
      if (state.hidden === Boolean(hidden)) return;
      update({ hidden: Boolean(hidden) });
      resetReaction();
    },
    setAppearance(appearance, wave = true) {
      if (!appearances.includes(appearance)) throw new TypeError("Unknown appearance.");
      update({ appearance });
      if (wave) act("wave");
    },
    dock(side) {
      if (!["left", "right"].includes(side)) throw new TypeError("Unknown side.");
      update({ side, position: null, dragging: false });
      resetReaction();
    },
    place(position) {
      if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y))
        throw new TypeError("Invalid pet position.");
      if (state.position?.x === position.x && state.position?.y === position.y) return;
      update({ position: Object.freeze({ x: position.x, y: position.y }) });
    },
    drag(dragging) {
      if (state.dragging === Boolean(dragging)) return;
      update({ dragging: Boolean(dragging) });
      resetReaction();
    },
  };
}

/** Binds only the pet's own pointer events. It never reads page text or inputs. */
export function bindPet(shell, handle, art, pet, { world, insets } = {}) {
  let start = null;
  let suppressClick = false;
  const doc = shell.ownerDocument;
  const view = doc.defaultView;
  const viewport = () => ({
    width: doc.documentElement.clientWidth,
    height: view.innerHeight,
    insets: insets?.(),
  });
  function down(event) {
    if (event.button !== 0 || !event.isPrimary) return;
    const box = shell.getBoundingClientRect();
    start = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: box.left,
      top: box.top,
    };
    suppressClick = false;
    world?.begin(event.clientX, event.clientY);
  }
  function move(event) {
    if (start && start.id === event.pointerId) {
      world?.move(event.clientX, event.clientY);
      const dx = event.clientX - start.x,
        dy = event.clientY - start.y;
      if (!pet.getSnapshot().dragging && Math.hypot(dx, dy) < 6) return;
      if (!pet.getSnapshot().dragging) {
        pet.drag(true);
        handle.setPointerCapture(event.pointerId);
      }
      event.preventDefault();
      const box = shell.getBoundingClientRect();
      pet.place(clampPosition({ x: start.left + dx, y: start.top + dy }, box, viewport()));
      return;
    }
    if (event.pointerType === "touch" || event.buttons) return;
    const part = event.target?.closest?.("[data-zone]");
    if (part && art.contains(part)) {
      pet.hover(part.dataset.zone);
      return;
    }
    if (art.querySelector?.("[data-zone]")) {
      pet.leave();
      return;
    }
    const box = art.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    pet.point(x, y);
  }
  function up(event) {
    if (!start || start.id !== event.pointerId) return;
    suppressClick = event.type !== "pointercancel" && pet.getSnapshot().dragging;
    start = null;
    const wasDragged = pet.getSnapshot().dragging;
    pet.drag(false);
    world?.end(event.clientX, event.clientY, event.type !== "pointerup" || !wasDragged);
    if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
  }
  function click(event) {
    if (suppressClick) {
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressClick = false;
      return;
    }
    pet.tap();
  }
  function leave() {
    if (start && !pet.getSnapshot().dragging) start = null;
    pet.leave();
  }
  function resize() {
    world?.refresh();
    const position = pet.getSnapshot().position;
    if (position) pet.place(clampPosition(position, shell.getBoundingClientRect(), viewport()));
  }
  handle.addEventListener("pointerdown", down);
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", up);
  handle.addEventListener("pointercancel", up);
  handle.addEventListener("lostpointercapture", up);
  handle.addEventListener("pointerleave", leave);
  handle.addEventListener("click", click, true);
  view.addEventListener("resize", resize);
  const observer = view.ResizeObserver ? new view.ResizeObserver(resize) : null;
  observer?.observe(shell);
  resize();
  return () => {
    observer?.disconnect();
    if (start && handle.hasPointerCapture(start.id)) handle.releasePointerCapture(start.id);
    if (pet.getSnapshot().dragging) pet.drag(false);
    handle.removeEventListener("pointerdown", down);
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", up);
    handle.removeEventListener("pointercancel", up);
    handle.removeEventListener("lostpointercapture", up);
    handle.removeEventListener("pointerleave", leave);
    handle.removeEventListener("click", click, true);
    view.removeEventListener("resize", resize);
  };
}
