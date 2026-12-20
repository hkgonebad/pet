import { clampPosition, createPetState } from "@hkgonebad/pet/behavior";
import { getControls } from "@hkgonebad/pet/command";
import { readSkin, resolveSkinBehavior } from "@hkgonebad/pet/skin";
import { createPetWorld, placeNearDrop } from "@hkgonebad/pet/world";
import { createActor, type SnapshotFrom } from "xstate";
import { contextsEqual, validateContext } from "../core/context.js";
import {
  getDefaultPreferences,
  loadPreferences,
  readDockPosition,
  savePreferences,
} from "../core/preferences.js";
import { type PetMachineEvent, petMachine } from "../core/state.js";
import { canShowProactiveTip, defaultTips, selectTip } from "../core/tips.js";
import type {
  PetActivityFrame,
  PetActivityPhase,
  PetAnchor,
  PetConfig,
  PetContext,
  PetController,
  PetEvent,
  PetLayout,
  PetPlace,
  PetPose,
  PetPreferences,
  PetTipState,
  TipRule,
} from "../core/types.js";
import { askProvider } from "./ask.js";
import { createHeldMotion } from "./heldMotion.js";
import { type LocalActivity, localActivities, pickLocalActivity } from "./localActivities.js";
import { movePet } from "./move.js";
import { peekPoint } from "./peek.js";
import { createPointerLook } from "./pointerLook.js";
import { type BubbleContent, PetRenderer } from "./renderer.js";

const WALK_DISTANCE = 60;

function validLayout(layout: PetLayout): PetLayout {
  const rect = (value: unknown) => {
    if (!value || typeof value !== "object") return false;
    const r = value as Record<string, unknown>;
    return (
      [r.x, r.y, r.width, r.height].every((n) => typeof n === "number" && Number.isFinite(n)) &&
      (r.width as number) >= 0 &&
      (r.height as number) >= 0
    );
  };
  return {
    zones: Array.isArray(layout?.zones)
      ? layout.zones.filter((z) => z && typeof z.id === "string" && rect(z.rect))
      : [],
    exclusions: Array.isArray(layout?.exclusions)
      ? layout.exclusions.filter((z) => z && typeof z.id === "string" && rect(z.rect))
      : [],
  };
}

export function createBrowserPet(config: PetConfig): PetController {
  const initialContext = validateContext(config.context);
  if (!initialContext) throw new Error("Invalid pet context");
  if (!config.skin) throw new Error("Pass your pet skin.");
  let skin = "renderPose" in config.skin ? config.skin : readSkin(config.skin);
  const behavior = createPetState(
    ["default"],
    "renderPose" in skin ? config.behavior : resolveSkinBehavior(skin, config.behavior),
  );
  behavior.setClips("renderPose" in skin ? undefined : skin.actions);
  behavior.setAuto(!("renderPose" in skin));
  behavior.start();
  const instanceId = `pet-${config.hostId}-${Math.random().toString(36).slice(2)}`;
  const labels = config.labels ?? {};
  const tips: TipRule[] = config.tips ?? defaultTips;
  let displayName = config.displayName?.trim().slice(0, 80) || "Companion";
  let randomState = [...config.hostId].reduce(
    (value, char) => (value * 31 + char.charCodeAt(0)) >>> 0,
    7,
  );
  const random = () => {
    randomState = (randomState * 1664525 + 1013904223) >>> 0;
    return randomState / 0x1_0000_0000;
  };
  let actions = config.actions ?? [];
  let ai = config.ai;
  let preferences: PetPreferences = { ...getDefaultPreferences(), ...config.preferences };
  const stored = loadPreferences(config.hostId, config.storagePrefix);
  if (stored) preferences = { ...preferences, ...stored };
  if (!config.preferences?.movement && (config.hostId.includes("docs") || window.innerWidth <= 640))
    preferences.movement = "dock";
  let layout = validLayout(config.layout ?? { zones: [], exclusions: [] });
  let context = initialContext;
  let destroyed = false;
  let appeared = false;
  let entranceTimer: ReturnType<typeof setTimeout> | null = null;
  let tickTimer: ReturnType<typeof setInterval> | null = null;
  let returnTimer: ReturnType<typeof setTimeout> | null = null;
  let activityBusy = false;
  let activityAbort: AbortController | null = null;
  let lastLocalActivity: string | undefined;
  let places: PetPlace[] = [];
  let exclusions = layout.exclusions;
  let flying = false;
  function refreshBounds() {
    exclusions = layout.exclusions.concat(
      places.filter((p) => p.kind === "obstacle" || p.kind === "form"),
    );
    if (!appeared || drag || destroyed) return;
    if (!hasPlacement || !safeRect(renderer.getPetRect())) {
      cancelActivity(false);
      void requestPlacement(true);
    }
  }
  let anchors: PetAnchor[] = [];
  let lastDropReaction = -Infinity;
  let safeDock = preferences.dockPosition;
  const animationHooks = config.animationHooks;
  let aiAbort: AbortController | null = null;
  let activityFrameOwner: AbortController | null = null;
  let activityCleanupInProgress = false;
  function cancelAsk() {
    const current = aiAbort;
    aiAbort = null;
    current?.abort();
  }
  const pauseReasons = new Set<string>();
  const activeOverlayIds = new Set<string>();
  let entranceReady = false;
  if (document.hidden) pauseReasons.add("tab");
  function isPaused() {
    return (
      pauseReasons.size > 0 || Object.values(actor.getSnapshot().context.suppressed).some(Boolean)
    );
  }
  function updatePause() {
    if (isPaused()) {
      cancelAsk();
      sendMachine({ type: "BUBBLE_DISMISS" });
      sendMachine({ type: "SUSPEND" });
    } else {
      sendMachine({ type: "RESUME" });
      if (!appeared) resumeEntrance();
      else if (!hasPlacement) void requestPlacement(true);
    }
  }
  const onVisibilityChange = () => {
    if (document.hidden) {
      pauseReasons.add("tab");
      cancelActivity();
    } else pauseReasons.delete("tab");
    updatePause();
  };
  const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const onMotionPreferenceChange = () => {
    if (reducedMotion()) cancelActivity();
    sync(actor.getSnapshot());
  };
  let previousBody = "idle";
  let previousHelp = "closed";
  let hasPlacement = false;
  let placementVersion = 0;
  let currentSafePosition = preferences.dockPosition;
  let resizeFrame: number | null = null;
  let drag: {
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    last: { x: number; y: number };
    samples: Array<{ x: number; y: number; at: number }>;
  } | null = null;
  const cancelActivity = (restoreDock = true) => {
    if (activityCleanupInProgress) return;
    world.stop();
    flying = false;
    pointerLook.stop();
    heldMotion.stop();
    if (returnTimer) clearTimeout(returnTimer);
    returnTimer = null;
    const owner = activityAbort;
    owner?.abort();
    cleanupActivity(owner, restoreDock);
  };
  const waitActivity = (signal: AbortSignal, ms: number) =>
    new Promise<void>((resolve, reject) => {
      if (signal.aborted) {
        reject(new DOMException("Activity cancelled", "AbortError"));
        return;
      }
      const timer = setTimeout(() => {
        cleanup();
        resolve();
      }, ms);
      const onAbort = () => {
        cleanup();
        reject(new DOMException("Activity cancelled", "AbortError"));
      };
      const cleanup = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", onAbort);
      };
      signal.addEventListener("abort", onAbort, { once: true });
    });
  const runPhase = (
    signal: AbortSignal,
    phase: PetActivityPhase,
    durationMs: number,
    startProgress: number,
    endProgress: number,
    from: { x: number; y: number },
    to: { x: number; y: number },
    anchor?: { id: string; x: number; y: number },
  ) =>
    movePet(
      from,
      to,
      durationMs,
      signal,
      (point) => {
        const rect = renderer.getPetRect();
        if (!safeRect(activityEnvelope(point, rect))) return false;
        if (
          anchor &&
          !safeRect(
            activityEnvelope({ x: anchor.x - rect.width / 2, y: anchor.y - rect.height / 2 }, rect),
          )
        )
          return false;
        renderer.setActivityPhase(phase);
        renderer.setPosition(point.x, point.y);
        return true;
      },
      (point, progress) => {
        const rect = renderer.getPetRect();
        drawActivityFrame({
          phase,
          progress: startProgress + (endProgress - startProgress) * progress,
          position: { x: point.x, y: point.y, width: rect.width, height: rect.height },
          facing: to.x >= from.x ? "right" : "left",
          ...(anchor ? { anchor } : {}),
          cleanup: false,
        });
      },
      true,
    );
  const onResize = () => {
    if (resizeFrame !== null || !appeared || destroyed) return;
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = null;
      cancelActivity(false);
      void requestPlacement(true);
    });
  };
  const layoutsEqual = (a: PetLayout, b: PetLayout): boolean =>
    JSON.stringify(a) === JSON.stringify(b);
  const tipStates = new Map<string, PetTipState>();
  const seenEvents = new Set<string>();

  const renderer = new PetRenderer({
    mount: config.mount,
    skin,
    behavior,
    instanceId,
    displayName,
    onPetClick: () => sendMachine({ type: "PET_CLICKED" }),
    onPetPat: () => sendMachine({ type: "PET_PAT" }),
    onActionClick: handleAction,
    onBubbleDismiss: () => {
      cancelAsk();
      if (preferences.firstVisit) setPreferences({ firstVisit: false });
      const tipId = actor.getSnapshot().context.currentTipId;
      if (tipId)
        setPreferences({ dismissedTips: [...preferences.dismissedTips, tipId].slice(-100) });
      renderer.hideBubble();
      sendMachine({ type: "BUBBLE_DISMISS" });
    },
    onAsk: ask,
  });
  const getViewport = () => ({ width: window.innerWidth, height: window.innerHeight, margin: 8 });
  const world = createPetWorld(behavior, {
    rules: "renderPose" in skin ? {} : skin.world,
    getBody: () => renderer.getPetRect(),
    getViewport,
    place({ x, y }) {
      const { width, height } = renderer.getPetRect();
      if (!safeRect({ x, y, width, height })) return false;
      currentSafePosition = { x, y };
      renderer.setPosition(x, y);
      behavior.place(currentSafePosition);
      return true;
    },
    onBusy(value) {
      if (destroyed) return;
      if (value) {
        pauseReasons.add("form-focus");
        cancelActivity();
      } else pauseReasons.delete("form-focus");
      updatePause();
    },
    onChange({ motion }) {
      if (destroyed) return;
      if (motion === "places") {
        places = world.getEnvironment();
        refreshBounds();
      }
      if (motion === "thrown") flying = true;
      if (["rest", "landed", "perched"].includes(motion)) {
        flying = false;
        if (currentSafePosition) setPreferences({ dockPosition: currentSafePosition });
      }
    },
  });
  function emitActivityFrame(phase: PetActivityPhase, progress: number, cleanup = false): void {
    drawActivityFrame({
      phase,
      progress: Math.max(0, Math.min(1, progress)),
      position: renderer.getPetRect(),
      facing:
        renderer.getPetRect().x >= (safeDock?.x ?? renderer.getPetRect().x) ? "right" : "left",
      cleanup,
    });
  }
  function drawActivityFrame(frame: PetActivityFrame): void {
    renderer.drawActivityFrame(frame);
    animationHooks?.onActivityFrame?.(frame);
  }
  function cleanupActivity(
    owner: AbortController | null,
    restoreDock = true,
    completed = false,
    pose?: PetPose,
  ): void {
    if (owner && activityAbort !== owner) return;
    if (activityCleanupInProgress) return;
    activityCleanupInProgress = true;
    const ownsFrame = !owner || activityFrameOwner === owner;
    if (ownsFrame) {
      // Claim cleanup before host drawing code can re-enter the controller.
      activityFrameOwner = null;
    }
    if (owner === null || activityAbort === owner) activityAbort = null;
    activityBusy = false;
    const safe = (callback: () => void) => {
      try {
        callback();
      } catch {
        /* cleanup continues */
      }
    };
    safe(() => renderer.stopWalkAnimation());
    safe(() => renderer.setLocalActivity(null));
    safe(() => renderer.setPlaceNote(null));
    safe(() => renderer.clearLook());
    safe(() => renderer.setActivityPhase("idle"));
    safe(() => renderer.setHeldMotion(null));
    safe(() => renderer.setFlightRotation(null));
    if (ownsFrame) safe(() => emitActivityFrame("idle", 1, true));
    const dock = currentSafePosition ?? safeDock;
    if (!completed && restoreDock && !destroyed && dock)
      safe(() => renderer.setPosition(dock.x, dock.y));
    safe(() => renderer.renderPose(pose ?? "idle"));
    activityCleanupInProgress = false;
  }
  const actor = createActor(petMachine, { input: { pageContext: context, preferences, layout } });
  const pointerLook = createPointerLook({
    canLook: () => {
      const snapshot = actor.getSnapshot();
      return (
        !destroyed &&
        appeared &&
        hasPlacement &&
        !drag &&
        !activityBusy &&
        !preferences.hidden &&
        !preferences.motionPaused &&
        !isPaused() &&
        !reducedMotion() &&
        snapshot.value === "visible" &&
        renderer.isResting() &&
        !Object.values(snapshot.context.suppressed).some(Boolean) &&
        (!renderer.isBubbleOpen() || renderer.isPassiveBubble())
      );
    },
    getRect: () => renderer.getPetRect(),
    paint: (x, y, wave) => renderer.setLook(x, y, wave),
    clear: () => renderer.clearLook(),
  });
  const onCursorMove = (event: PointerEvent) => {
    if ("renderPose" in skin) pointerLook.move(event);
  };
  const heldMotion = createHeldMotion((frame) => renderer.setHeldMotion(frame));
  const onCursorLeave = () => pointerLook.stop();
  const onPointerDown = (event: PointerEvent) => {
    if (
      event.button !== 0 ||
      drag ||
      destroyed ||
      (renderer.isBubbleOpen() && !renderer.isPassiveBubble())
    )
      return;
    const rect = renderer.getPetRect();
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: rect.x,
      originY: rect.y,
      last: { x: rect.x, y: rect.y },
      samples: [{ x: event.clientX, y: event.clientY, at: performance.now() }],
    };
    cancelActivity();
    world.begin(event.clientX, event.clientY);
    renderer.setPosition(rect.x, rect.y);
    renderer.stopWalkAnimation();
    renderer.petAnchor.setPointerCapture?.(event.pointerId);
    renderer.setActivityPhase("held");
    if (!preferences.motionPaused && !reducedMotion()) {
      renderer.setHeldOrigin(
        (event.clientX - rect.x) / rect.width,
        (event.clientY - rect.y) / rect.height,
      );
      heldMotion.start(event.clientX, event.clientY);
    }
    sendMachine({ type: "DRAG_START" });
    event.preventDefault();
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag.samples.push({ x: event.clientX, y: event.clientY, at: performance.now() });
    if (drag.samples.length > 12) drag.samples.shift();
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return;
    world.move(event.clientX, event.clientY);
    heldMotion.move(event.clientX, event.clientY);
    renderer.dismissForDrag();
    renderer.setDragging(true);
    const rect = renderer.getPetRect();
    const candidate = clampPosition(
      {
        x: drag.originX + event.clientX - drag.startX,
        y: drag.originY + event.clientY - drag.startY,
      },
      rect,
      getViewport(),
    );
    if (safeRect({ ...candidate, width: rect.width, height: rect.height })) {
      drag.last = candidate;
      renderer.setPosition(candidate.x, candidate.y);
    }
  };
  const endDrag = (event: PointerEvent, cancelled = false) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const current = drag;
    const releaseMotion = heldMotion.getReleaseMotion();
    heldMotion.stop();
    let placed = false;
    drag = null;
    renderer.setDragging(false);
    if (Math.hypot(current.last.x - current.originX, current.last.y - current.originY) >= 5) {
      renderer.skipDropClick();
    }
    const rect = renderer.getPetRect();
    const now = performance.now();
    current.samples.push({ x: event.clientX, y: event.clientY, at: now });
    const recent = current.samples.filter((sample) => now - sample.at <= 120);
    const first = recent[0] ?? current.samples[0];
    const velocity =
      first && now > first.at
        ? {
            x: (event.clientX - first.x) / (now - first.at),
            y: (event.clientY - first.y) / (now - first.at),
          }
        : { x: 0, y: 0 };
    if (cancelled || !safeRect({ ...current.last, width: rect.width, height: rect.height })) {
      renderer.setActivityPhase("idle");
      renderer.setPosition(
        currentSafePosition?.x ?? current.originX,
        currentSafePosition?.y ?? current.originY,
      );
    } else if (
      "renderPose" in skin &&
      Math.hypot(velocity.x, velocity.y) > 0.75 &&
      !preferences.motionPaused &&
      !reducedMotion()
    )
      void startThrow(velocity.x, velocity.y, releaseMotion);
    else {
      renderer.setActivityPhase("idle");
      safeDock = current.last;
      currentSafePosition = current.last;
      setPreferences({ dockPosition: current.last });
      placed = Math.hypot(current.last.x - current.originX, current.last.y - current.originY) >= 5;
    }
    renderer.petAnchor.releasePointerCapture?.(event.pointerId);
    sendMachine({ type: "DRAG_END" });
    if (placed && !("renderPose" in skin)) {
      world.end(event.clientX, event.clientY);
      return;
    }
    if (placed && performance.now() - lastDropReaction > 8000) {
      const place = placeNearDrop(renderer.getPetRect(), places);
      const activity = localActivities.find((item) => item.id === place?.reaction);
      if (place && activity && canStartActivity()) {
        lastDropReaction = performance.now();
        startLocalActivity(activity, place);
      }
    }
  };
  function reducedMotion(): boolean {
    return motionQuery?.matches ?? false;
  }
  async function startThrow(
    vx: number,
    vy: number,
    release: { angle: number; angularVelocity: number },
  ): Promise<void> {
    if (!canStartActivity() || !safeDock) return;
    const controller = new AbortController();
    activityAbort?.abort();
    activityAbort = controller;
    activityFrameOwner = controller;
    activityBusy = true;
    const signal = controller.signal;
    const flightStartedAt = performance.now();
    let peeking = false;
    let landed = false;
    try {
      renderer.setActivityPhase("throw");
      const current = renderer.getPetRect();
      const speed = Math.hypot(vx, vy);
      const scale = speed ? Math.min(1, 4 / speed) : 0;
      vx *= scale;
      vy *= scale;
      const xTime =
        vx === 0
          ? Infinity
          : ((vx > 0 ? window.innerWidth + 24 : -current.width - 24) - current.x) / vx;
      const yTime =
        vy === 0
          ? Infinity
          : ((vy > 0 ? window.innerHeight + 24 : -current.height - 24) - current.y) / vy;
      const exitTime = Math.min(xTime, yTime);
      if (!Number.isFinite(exitTime) || exitTime < 0) throw new Error("No throw path.");
      const outside = { x: current.x + vx * exitTime, y: current.y + vy * exitTime };
      const limit = (value: number, size: number, viewport: number) =>
        Math.max(16, Math.min(viewport - size - 16, value));
      const landing = {
        x: limit(outside.x, current.width, window.innerWidth),
        y: limit(outside.y, current.height, window.innerHeight),
      };
      const side = xTime < yTime ? (vx > 0 ? "right" : "left") : vy > 0 ? "bottom" : "top";
      const peek = peekPoint(side, landing, current, {
        width: window.innerWidth,
        height: window.innerHeight,
      });
      const move = async (
        to: { x: number; y: number },
        ms: number,
        progressStart: number,
        progressEnd: number,
      ) => {
        const from = renderer.getPetRect();
        renderer.setPosition(from.x, from.y);
        await movePet(from, to, ms, signal, (point) => {
          // Include extended hands, feet and the space crossed since the last frame.
          const rect = renderer.getPetRect();
          const elapsed = performance.now() - flightStartedAt;
          const angle = release.angle + (release.angularVelocity * elapsed) / 1000;
          const radians = (angle * Math.PI) / 180;
          const envelope = {
            x:
              Math.min(rect.x, point.x) -
              (Math.abs(Math.cos(radians) * rect.width) +
                Math.abs(Math.sin(radians) * rect.height) -
                rect.width) /
                2 -
              16,
            y:
              Math.min(rect.y, point.y) -
              (Math.abs(Math.sin(radians) * rect.width) +
                Math.abs(Math.cos(radians) * rect.height) -
                rect.height) /
                2 -
              12,
            width:
              rect.width +
              Math.abs(point.x - rect.x) +
              Math.abs(Math.cos(radians) * rect.width) +
              Math.abs(Math.sin(radians) * rect.height) -
              rect.width +
              32,
            height:
              rect.height +
              Math.abs(point.y - rect.y) +
              Math.abs(Math.sin(radians) * rect.width) +
              Math.abs(Math.cos(radians) * rect.height) -
              rect.height +
              24,
          };
          if (!clearOfExclusions(envelope)) return false;
          if (!peeking) renderer.setFlightRotation(angle);
          renderer.setAnimatedPosition(point.x, point.y, from.x, from.y);
          const segmentDistance = Math.hypot(to.x - from.x, to.y - from.y) || 1;
          const segmentProgress = Math.min(
            1,
            Math.hypot(point.x - from.x, point.y - from.y) / segmentDistance,
          );
          emitActivityFrame(
            peeking ? "peek" : "throw",
            progressStart + (progressEnd - progressStart) * segmentProgress,
          );
          return true;
        });
        renderer.setPosition(to.x, to.y);
      };
      renderer.renderPose("concerned");
      await move(outside, Math.max(250, Math.min(900, exitTime)), 0, 0.25);
      renderer.setActivityPhase("peek");
      renderer.setPeekSide(side);
      peeking = true;
      renderer.setFlightRotation(null);
      await waitActivity(signal, 260);
      for (let count = 0; count < 3; count += 1) {
        renderer.renderPose(count === 1 ? "happy" : "concerned");
        await move(peek, 230, 0.25 + count * 0.2, 0.38 + count * 0.2);
        await waitActivity(signal, 280);
        await move(outside, 200, 0.38 + count * 0.2, 0.45 + count * 0.2);
        await waitActivity(signal, 180);
      }
      renderer.setActivityPhase("land");
      peeking = false;
      renderer.setFlightRotation(
        release.angle + (release.angularVelocity * (performance.now() - flightStartedAt)) / 1000,
      );
      const target = safeRect({ ...landing, width: current.width, height: current.height })
        ? landing
        : safeDock;
      await move(target, 650, 0.85, 1);
      landed = true;
      renderer.renderPose("happy");
      await waitActivity(signal, 400);
    } catch {
      /* interruption restores the safe dock in the owner cleanup */
    } finally {
      cleanupActivity(controller, true, landed);
    }
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && drag) {
      endDrag({ pointerId: drag.pointerId } as PointerEvent, true);
      event.preventDefault();
    } else if (event.key === "Escape" && (activityBusy || flying)) {
      cancelActivity();
    } else if (event.key === "Escape" && !renderer.isBubbleOpen() && behavior.getState().action)
      behavior.clearAction();
  };
  const onPointerUp = (event: PointerEvent) => endDrag(event);
  const onPointerCancel = (event: PointerEvent) => endDrag(event, true);
  const onLostPointerCapture = (event: PointerEvent) => endDrag(event, true);
  renderer.petAnchor.addEventListener("pointerdown", onPointerDown);
  renderer.petAnchor.addEventListener("pointermove", onPointerMove);
  renderer.petAnchor.addEventListener("pointerup", onPointerUp);
  renderer.petAnchor.addEventListener("pointercancel", onPointerCancel);
  renderer.petAnchor.addEventListener("lostpointercapture", onLostPointerCapture);
  window.addEventListener("keydown", onKeyDown);

  function sendMachine(event: PetMachineEvent): void {
    if (destroyed) return;
    if (["TASK_STARTED", "TASK_COMPLETED", "TASK_FAILED"].includes(event.type) && activityBusy)
      cancelActivity();
    actor.send(event);
    switch (event.type) {
      case "PET_CLICKED":
        if (!("renderPose" in skin)) behavior.tap();
        break;
      case "PET_PAT":
      case "TASK_COMPLETED":
        if ("renderPose" in skin) behavior.playClip("happy", 1800);
        else if (event.type === "PET_PAT") behavior.tap();
        else behavior.event("task.done");
        break;
      case "TASK_FAILED":
        if ("renderPose" in skin) behavior.playClip("concerned", 1800);
        else behavior.event("task.error");
        break;
      case "TASK_STARTED":
        behavior.event("task.started");
        break;
      case "PAGE_CHANGED":
        behavior.clearAction();
        behavior.event("page.changed");
        break;
    }
  }
  function showPanel(
    text = context.phase === "blocked"
      ? "This task needs your help before it can continue."
      : `I'm ${displayName}. I can help with this page.`,
    type: BubbleContent["type"] = "panel",
    allowAsk = false,
  ): void {
    cancelActivity(false);
    const allowed = [...new Set(context.actionIds)].flatMap((id) => {
      const action = actions.find((item) => item.id === id);
      return action ? [{ id: "host:" + id, label: action.label }] : [];
    });
    renderer.showBubble(
      {
        text,
        type,
        focus: true,
        allowAsk,
        actions: [
          { id: "help-page", label: labels.help ?? "Help with this page" },
          ...((ai?.ask || ai?.askStream) && context.ai === "ready"
            ? [{ id: "ask-pet", label: labels.ask ?? `Ask ${displayName}` }]
            : []),
          { id: "play", label: labels.play ?? "Play" },
          ...allowed,
          { id: "show-trick", label: "Show a trick" },
          { id: "settings", label: labels.settings ?? "Pet settings" },
        ],
      },
      renderer.petAnchor,
    );
  }
  function playable() {
    return behavior
      .getAvailableActions()
      .filter((name) => !["idle", "thinking", "talking"].includes(name));
  }
  function handleAction(id: string): void {
    if (destroyed || preferences.hidden || isPaused()) return;
    if (id === "not-now" || id === "dismiss" || id === "show-tips") {
      if (id === "show-tips") setPreferences({ tips: true });
      setPreferences({ firstVisit: false });
      renderer.hideBubble();
      sendMachine({ type: "BUBBLE_DISMISS" });
      return;
    }
    if (id === "help-page") {
      const topics = context.topicIds
        .map((topic) => config.topics?.[topic])
        .filter((value): value is string => Boolean(value));
      showPanel(
        topics.join(" ") ||
          "This page has no local help topic yet. The main page remains the source of truth.",
      );
      return;
    }
    if (id === "ask-pet") {
      showPanel(
        "Ask a question about this page. AI help is only used after you submit.",
        "panel",
        true,
      );
      return;
    }
    if (id === "stop-ai") {
      cancelAsk();
      renderer.showBubble(
        {
          text: "The request stopped. Local page help is still available.",
          type: "answer",
          focus: true,
        },
        renderer.petAnchor,
      );
      return;
    }
    if (id.startsWith("host:")) {
      const key = id.slice(5);
      const action = actions.find((item) => item.id === key);
      if (!action || !context.actionIds.includes(key) || destroyed) return;
      const page = context;
      renderer.hideBubble();
      sendMachine({ type: "BUBBLE_DISMISS" });
      const failed = () => {
        if (
          !destroyed &&
          page === context &&
          !isPaused() &&
          !preferences.hidden &&
          !renderer.isBubbleOpen()
        ) {
          sendMachine({ type: "REQUEST_HELP" });
          showPanel("That action could not run. Please try again.");
        }
      };
      try {
        void Promise.resolve(action.handler()).catch(failed);
      } catch {
        failed();
      }
      return;
    }
    if (id === "play") {
      if (
        context.phase === "blocked" ||
        context.phase === "running" ||
        actor.getSnapshot().context.body === "focused"
      ) {
        showPanel("Finish the current task before playing.");
        return;
      }
      const paused = preferences.motionPaused || reducedMotion();
      renderer.showBubble(
        {
          text: paused
            ? reducedMotion()
              ? "Your device has reduced motion turned on."
              : "Motion is paused. Resume in Pet settings to play."
            : "Pick a little break. These are local tricks, not tasks. Escape stops play.",
          type: "panel",
          focus: true,
          choices: true,
          actions: paused
            ? [{ id: "settings", label: labels.settings ?? "Pet settings" }]
            : !("renderPose" in skin)
              ? playable().map((action) => ({ id: "move:" + action, label: action }))
              : [
                  ...localActivities.map((activity) => ({
                    id: `play:${activity.id}`,
                    label: activity.label,
                    detail: activity.detail,
                  })),
                  { id: "show-trick", label: "Tissue trick", detail: "Reach, pull and flutter." },
                  { id: "play:run", label: "Take a run", detail: "A quick, safe dash." },
                  { id: "show-jetpack", label: "Fly", detail: "Travel to an approved anchor." },
                ],
        },
        renderer.petAnchor,
      );
      return;
    }
    if (id.startsWith("move:") && !("renderPose" in skin)) {
      const action = id.slice(5);
      if (!playable().includes(action)) return;
      renderer.hideBubble();
      sendMachine({ type: "BUBBLE_DISMISS" });
      renderer.command({ action });
      return;
    }
    if (id.startsWith("play:")) {
      const activity = localActivities.find((item) => `play:${item.id}` === id);
      if (!activity && id !== "play:run") return;
      renderer.hideBubble();
      sendMachine({ type: "BUBBLE_DISMISS" });
      if (activity) startLocalActivity(activity, undefined, true);
      else startWalking(true, true);
      return;
    }
    if (id === "show-trick") {
      renderer.hideBubble();
      sendMachine({ type: "BUBBLE_DISMISS" });
      showTrick(true);
      return;
    }
    if (id === "show-jetpack") {
      renderer.hideBubble();
      sendMachine({ type: "BUBBLE_DISMISS" });
      showJetpack(true);
      return;
    }
    if (id === "settings") {
      renderer.showBubble(
        {
          text: `Choose how ${displayName} behaves.`,
          type: "panel",
          actions: [
            {
              id: preferences.movement === "roam" ? "stay-here" : "roam",
              label: preferences.movement === "roam" ? "Stay here" : "Roam",
            },
            {
              id: preferences.motionPaused ? "resume-motion" : "pause-motion",
              label: preferences.motionPaused ? "Resume motion" : "Pause motion",
            },
            { id: "hide", label: labels.hide ?? `Hide ${displayName}` },
            { id: "tips", label: preferences.tips ? "Turn tips off" : "Turn tips on" },
            { id: "move-left", label: "Move left" },
            { id: "move-right", label: "Move right" },
          ],
        },
        renderer.petAnchor,
      );
      return;
    }
    if (id === "hide") {
      setPreferences({ hidden: true });
      sendMachine({ type: "HIDE" });
      return;
    }
    if (id === "tips") {
      setPreferences({ tips: !preferences.tips });
      return;
    }
    if (id === "stay-here" || id === "roam") {
      setPreferences({ movement: id === "roam" ? "roam" : "dock" });
      if (id === "stay-here") {
        const { x, y } = renderer.getPetRect();
        currentSafePosition = { x, y };
        setPreferences({ dockPosition: { x, y } });
      }
      void requestPlacement(true);
      return;
    }
    if (id === "move-left" || id === "move-right") {
      const current = renderer.getPetRect();
      const direction = id === "move-left" ? -1 : 1;
      const x = Math.max(
        8,
        Math.min(window.innerWidth - current.width - 8, current.x + direction * WALK_DISTANCE),
      );
      if (safeRect({ x, y: current.y, width: current.width, height: current.height })) {
        renderer.setPosition(x, current.y);
        currentSafePosition = { x, y: current.y };
        setPreferences({ dockPosition: { x, y: current.y } });
      }
      return;
    }
    if (id === "pause-motion" || id === "resume-motion") {
      setPreferences({ motionPaused: id === "pause-motion" });
      return;
    }
  }
  async function ask(question: string): Promise<void> {
    if (!ai || (!ai.ask && !ai.askStream) || context.ai !== "ready") {
      renderer.showBubble(
        {
          text: "AI help isn't available right now. I can still show the guide.",
          type: "unavailable",
        },
        renderer.petAnchor,
      );
      return;
    }
    cancelAsk();
    const controller = new AbortController();
    aiAbort = controller;
    renderer.showBubble(
      {
        text: "Thinking about this page...",
        type: "panel",
        actions: [{ id: "stop-ai", label: "Stop" }],
        focus: false,
      },
      renderer.petAnchor,
    );
    try {
      const text = await askProvider(ai, context, question, controller, (text) => {
        if (aiAbort === controller) renderer.updateBubble(text);
      });
      if (aiAbort === controller) renderer.showBubble({ text, type: "answer" }, renderer.petAnchor);
    } catch (error) {
      if (aiAbort === controller)
        renderer.showBubble(
          {
            text:
              error instanceof DOMException && error.name === "TimeoutError"
                ? "The help request timed out. The local page guide is still available."
                : "The help request failed. Try the local page guide instead.",
            type: "answer",
          },
          renderer.petAnchor,
        );
    } finally {
      if (aiAbort === controller) aiAbort = null;
    }
  }
  function canStartActivity(): boolean {
    return !activityBlockReason();
  }
  function activityBlockReason(allowOwnBubble = false): string | null {
    const snapshot = actor.getSnapshot();
    if (activityCleanupInProgress) return "activity cleanup is in progress";
    if (destroyed || !appeared || !hasPlacement) return "placement is not ready";
    if (preferences.hidden) return "hidden";
    if (context.phase === "blocked") return "the task needs your help";
    if (preferences.motionPaused || reducedMotion()) return "motion is paused";
    if (isPaused()) return "the page is paused";
    if (context.phase === "running" || snapshot.context.body === "focused")
      return "a task is running";
    if (activityBusy || flying) return "another activity is running";
    if (!allowOwnBubble && renderer.isBubbleOpen()) return "the help panel is open";
    if (snapshot.value !== "visible" && snapshot.value !== "held")
      return "the pet is not available";
    return null;
  }
  function startWalking(run = false, explicit = false): void {
    if ((!explicit && preferences.movement !== "roam") || activityBlockReason(explicit)) return;
    pointerLook.stop();
    activityBusy = true;
    const current = renderer.getPetRect();
    const direction = random() > 0.5 ? 1 : -1;
    const target = {
      x: Math.max(
        8,
        Math.min(window.innerWidth - current.width - 8, current.x + direction * WALK_DISTANCE),
      ),
      y: current.y,
    };
    const candidate = { x: target.x, y: target.y, width: current.width, height: current.height };
    const zones = layout.zones.length
      ? layout.zones
      : [
          {
            id: "viewport",
            rect: { x: 8, y: 8, width: window.innerWidth - 16, height: window.innerHeight - 16 },
          },
        ];
    const zone = zones.find(
      (z) =>
        candidate.x >= z.rect.x &&
        candidate.x + candidate.width <= z.rect.x + z.rect.width &&
        candidate.y >= z.rect.y &&
        candidate.y + candidate.height <= z.rect.y + z.rect.height &&
        !exclusions.some((e) => {
          const a = e.rect;
          const padding = e.padding ?? 8;
          for (let index = 0; index <= 10; index += 1) {
            const x = current.x + ((target.x - current.x) * index) / 10;
            const y = current.y + ((target.y - current.y) * index) / 10;
            if (
              !(
                x + current.width < a.x - padding ||
                a.x + a.width + padding < x ||
                y + current.height < a.y - padding ||
                a.y + a.height + padding < y
              )
            )
              return true;
          }
          return false;
        }),
    );
    if (!zone) {
      activityBusy = false;
      return;
    }
    const distance = Math.abs(target.x - current.x);
    const durationMs = Math.max(400, (distance / (run ? 90 : 48)) * 1000);
    renderer[run ? "startRunAnimation" : "startWalkAnimation"]((_, elapsedMs) => {
      const progress = Math.min(1, elapsedMs / durationMs);
      if (progress >= 1) {
        renderer.stopWalkAnimation();
        renderer.setPosition(target.x, target.y);
        currentSafePosition = target;
        behavior.place(target);
        renderer.renderPose("idle");
        activityBusy = false;
      } else
        renderer.setAnimatedPosition(
          current.x + (target.x - current.x) * progress,
          current.y,
          current.x,
          current.y,
        );
    });
  }
  function clearOfExclusions(candidate: {
    x: number;
    y: number;
    width: number;
    height: number;
  }): boolean {
    return exclusions.every((entry) => {
      const padding = entry.padding ?? 8;
      return (
        candidate.x + candidate.width < entry.rect.x - padding ||
        entry.rect.x + entry.rect.width + padding < candidate.x ||
        candidate.y + candidate.height < entry.rect.y - padding ||
        entry.rect.y + entry.rect.height + padding < candidate.y
      );
    });
  }
  function safeRect(candidate: { x: number; y: number; width: number; height: number }): boolean {
    const zones = layout.zones.length
      ? layout.zones
      : [
          {
            id: "viewport",
            rect: { x: 8, y: 8, width: window.innerWidth - 16, height: window.innerHeight - 16 },
          },
        ];
    return (
      zones.some(
        (zone) =>
          candidate.x >= zone.rect.x &&
          candidate.y >= zone.rect.y &&
          candidate.x + candidate.width <= zone.rect.x + zone.rect.width &&
          candidate.y + candidate.height <= zone.rect.y + zone.rect.height,
      ) && clearOfExclusions(candidate)
    );
  }
  function activityEnvelope(
    point: { x: number; y: number },
    rect: { width: number; height: number },
  ) {
    return { x: point.x - 16, y: point.y - 20, width: rect.width + 32, height: rect.height + 36 };
  }
  async function placePet(
    keepCurrent = false,
    version = placementVersion,
    owner = activityAbort,
  ): Promise<boolean> {
    const current = renderer.getPetRect();
    const valid = () =>
      version === placementVersion && !drag && activityAbort === owner && !activityBusy;
    const choices = [
      ...(keepCurrent && hasPlacement ? [current] : []),
      ...(preferences.dockPosition ? [preferences.dockPosition] : []),
    ];
    for (const preferred of choices) {
      if (!valid()) return false;
      const candidate = {
        x: Math.max(8, Math.min(preferred.x, window.innerWidth - current.width - 8)),
        y: Math.max(8, Math.min(preferred.y, window.innerHeight - current.height - 8)),
        width: current.width,
        height: current.height,
      };
      if (safeRect(candidate)) {
        renderer.setPosition(candidate.x, candidate.y);
        currentSafePosition = { x: candidate.x, y: candidate.y };
        return true;
      }
    }
    if (!valid()) return false;
    const placed = await renderer.positionNearEdge(layout.zones, exclusions);
    return valid() ? placed : false;
  }
  function requestPlacement(keepCurrent = false): Promise<boolean | undefined> {
    const version = ++placementVersion;
    const owner = activityAbort;
    return placePet(keepCurrent, version, owner).then((ok) => {
      if (
        version !== placementVersion ||
        owner !== activityAbort ||
        drag ||
        activityBusy ||
        destroyed
      )
        return undefined;
      hasPlacement = ok;
      if (ok) {
        const placed = renderer.getPetRect();
        currentSafePosition = { x: placed.x, y: placed.y };
        behavior.place(currentSafePosition);
        safeDock = currentSafePosition;
      }
      sync(actor.getSnapshot());
      return ok;
    });
  }
  function findSafeAnchor(rect: {
    x: number;
    y: number;
    width: number;
    height: number;
  }): PetAnchor | undefined {
    return anchors.find((anchor) => {
      const target = { x: anchor.point.x - rect.width / 2, y: anchor.point.y - rect.height / 2 };
      return safeFlightRoute(
        { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        target,
        rect,
      );
    });
  }
  function safeFlightRoute(
    start: { x: number; y: number; width: number; height: number },
    target: { x: number; y: number },
    rect: { width: number; height: number },
  ): boolean {
    const launch = { x: start.x, y: target.y };
    const points = [start, launch, { x: target.x, y: target.y }, start];
    return points.every((point, index) => {
      if (index === 0) return safeRect(activityEnvelope(point, rect));
      const previous = points[index - 1];
      if (!previous) return false;
      for (let step = 1; step <= 12; step += 1) {
        const progress = step / 12;
        if (
          !safeRect(
            activityEnvelope(
              {
                x: previous.x + (point.x - previous.x) * progress,
                y: previous.y + (point.y - previous.y) * progress,
              },
              rect,
            ),
          )
        )
          return false;
      }
      return true;
    });
  }
  function showTrick(allowOwnBubble = false): void {
    const blocked = activityBlockReason(allowOwnBubble);
    if (blocked) {
      renderer.showBubble(
        { text: `I can't play while ${blocked}.`, type: "panel", focus: true },
        renderer.petAnchor,
      );
      return;
    }
    if (!("renderPose" in skin)) {
      const action = skin.nature?.signature ?? playable()[0];
      if (action) renderer.command({ action });
      return;
    }
    pointerLook.stop();
    activityBusy = true;
    const controller = new AbortController();
    activityAbort?.abort();
    activityAbort = controller;
    activityFrameOwner = controller;
    void (async () => {
      const signal = controller.signal;
      let completed = false;
      try {
        animationHooks?.onPoseStart?.("happy");
        const current = renderer.getPetRect();
        const approvedAnchor = findSafeAnchor(current);
        const anchor = approvedAnchor
          ? { id: approvedAnchor.id, x: approvedAnchor.point.x, y: approvedAnchor.point.y }
          : undefined;
        const target = {
          x: current.x + Math.max(-48, Math.min(48, (anchor?.x ?? current.x) - current.x)),
          y: current.y + Math.max(-48, Math.min(48, (anchor?.y ?? current.y - 36) - current.y)),
        };
        await runPhase(signal, "tissue-reach", 220, 0, 0.12, current, current, anchor);
        await runPhase(signal, "tissue-grip", 160, 0.12, 0.2, current, current, anchor);
        await runPhase(signal, "tissue-extend", 260, 0.2, 0.36, current, target, anchor);
        await runPhase(signal, "tissue-pull", 220, 0.36, 0.48, target, target, anchor);
        await runPhase(
          signal,
          "tissue-swing",
          360,
          0.48,
          0.66,
          target,
          { x: target.x + 24, y: target.y - 16 },
          anchor,
        );
        await runPhase(
          signal,
          "tissue-release",
          180,
          0.66,
          0.74,
          { x: target.x + 24, y: target.y - 16 },
          current,
          anchor,
        );
        await runPhase(
          signal,
          "tissue-flutter",
          360,
          0.74,
          0.88,
          current,
          { x: current.x, y: current.y - 10 },
          anchor,
        );
        await runPhase(
          signal,
          "tissue-settle",
          180,
          0.88,
          0.96,
          { x: current.x, y: current.y - 10 },
          current,
          anchor,
        );
        await runPhase(signal, "tissue-retract", 140, 0.96, 0.985, current, current, anchor);
        await runPhase(signal, "land", 80, 0.985, 1, current, current, anchor);
        completed = true;
      } catch {
        /* cancelled activity is intentionally quiet */
      } finally {
        cleanupActivity(controller, true, completed);
        try {
          animationHooks?.onPoseEnd?.("happy");
        } catch {
          /* cleanup already completed */
        }
      }
    })();
  }
  function showJetpack(allowOwnBubble = false): void {
    const blocked = activityBlockReason(allowOwnBubble);
    if (blocked) {
      renderer.showBubble(
        { text: `I can't fly while ${blocked}.`, type: "panel", focus: true },
        renderer.petAnchor,
      );
      return;
    }
    const start = renderer.getPetRect();
    const approvedAnchor = findSafeAnchor(start);
    if (!approvedAnchor) {
      renderer.showBubble(
        { text: "I can't find a safe approved flight route here.", type: "panel", focus: true },
        renderer.petAnchor,
      );
      return;
    }
    pointerLook.stop();
    activityBusy = true;
    const controller = new AbortController();
    activityAbort?.abort();
    activityAbort = controller;
    activityFrameOwner = controller;
    void (async () => {
      const signal = controller.signal;
      let completed = false;
      try {
        const anchor = {
          id: approvedAnchor.id,
          x: approvedAnchor.point.x,
          y: approvedAnchor.point.y,
        };
        const target = {
          x: Math.max(8, Math.min(window.innerWidth - start.width - 8, anchor.x - start.width / 2)),
          y: Math.max(
            8,
            Math.min(window.innerHeight - start.height - 8, anchor.y - start.height / 2),
          ),
        };
        renderer.renderPose("happy");
        await runPhase(signal, "jetpack-prepare", 180, 0, 0.12, start, start, anchor);
        await runPhase(
          signal,
          "jetpack-launch",
          260,
          0.12,
          0.34,
          start,
          { x: start.x, y: target.y },
          anchor,
        );
        await runPhase(
          signal,
          "jetpack-travel",
          520,
          0.34,
          0.72,
          { x: start.x, y: target.y },
          target,
          anchor,
        );
        await runPhase(signal, "jetpack-land", 300, 0.72, 0.92, target, start, anchor);
        await runPhase(signal, "jetpack-settle", 160, 0.92, 1, start, start, anchor);
        completed = true;
      } catch {
        /* the activity owner emits cleanup and restores the safe dock */
      } finally {
        cleanupActivity(controller, true, completed);
      }
    })();
  }
  function startLocalActivity(
    activity: LocalActivity,
    place?: PetPlace,
    allowOwnBubble = false,
  ): void {
    if (activityBlockReason(allowOwnBubble)) return;
    const rect = renderer.getPetRect();
    // Arms and a small hop extend beyond the idle body, but never block input.
    if (
      !clearOfExclusions({
        x: rect.x - 16,
        y: rect.y - 10,
        width: rect.width + 32,
        height: rect.height + 14,
      })
    )
      return;
    pointerLook.stop();
    renderer.stopBlinkLoop();
    if (returnTimer) clearTimeout(returnTimer);
    returnTimer = null;
    activityBusy = true;
    const controller = new AbortController();
    activityAbort = controller;
    lastLocalActivity = activity.id;
    renderer.renderPose(activity.pose);
    renderer.setLocalActivity(activity.id);
    if (place) {
      const dx = (place.rect.x + place.rect.width / 2 - rect.x - rect.width / 2) / 200;
      const dy = (place.rect.y + place.rect.height / 2 - rect.y - rect.height / 2) / 200;
      renderer.setLook(Math.max(-1, Math.min(1, dx)), Math.max(-1, Math.min(1, dy)), false);
      renderer.setPlaceNote(place.message ?? null);
    }
    void (async () => {
      try {
        animationHooks?.onPoseStart?.(activity.pose);
        for (const face of activity.faces) {
          if (controller.signal.aborted) break;
          renderer.setExpression(face.expression);
          await waitActivity(controller.signal, face.durationMs);
        }
      } catch {
        // Escape, Hide, drag, route changes and pause use the same activity owner.
      } finally {
        if (activityAbort === controller) {
          activityAbort = null;
          activityBusy = false;
          renderer.setLocalActivity(null);
          renderer.setPlaceNote(null);
          renderer.clearLook();
          renderer.renderPose("idle");
          sync(actor.getSnapshot());
          animationHooks?.onPoseEnd?.(activity.pose);
        }
      }
    })();
  }
  function sync(snapshot: SnapshotFrom<typeof petMachine>): void {
    const visible =
      (snapshot.value === "visible" || snapshot.value === "held") &&
      !preferences.hidden &&
      hasPlacement &&
      !isPaused();
    if (
      !visible ||
      preferences.motionPaused ||
      pauseReasons.size ||
      activityBusy ||
      drag ||
      snapshot.context.body !== "idle" ||
      (snapshot.context.help !== "closed" && !renderer.isPassiveBubble())
    )
      pointerLook.stop();
    const motionPaused = preferences.motionPaused || reducedMotion() || !visible;
    if (
      motionPaused ||
      context.phase === "blocked" ||
      context.phase === "running" ||
      snapshot.context.body === "focused" ||
      snapshot.context.help !== "closed"
    ) {
      world.stop();
      flying = false;
    }
    behavior.setHidden(!visible);
    behavior.drag(Boolean(drag));
    behavior.setReducedMotion(reducedMotion());
    renderer.setBlocked(context.phase === "blocked");
    behavior.setPaused(preferences.motionPaused);
    behavior.suspend(
      activityBusy ||
        !!drag ||
        context.phase === "blocked" ||
        isPaused() ||
        (snapshot.context.help !== "closed" && !renderer.isPassiveBubble()),
    );
    behavior.setPhase(
      context.phase === "running" || snapshot.context.body === "focused" ? "thinking" : "idle",
    );
    renderer.setMotionPaused(motionPaused);
    if (visible) renderer.show();
    else renderer.hide();
    if (
      preferences.motionPaused ||
      activityBusy ||
      context.phase === "blocked" ||
      reducedMotion() ||
      snapshot.value !== "visible"
    )
      renderer.stopBlinkLoop();
    else if ("renderPose" in skin) renderer.startBlinkLoop();
    if (snapshot.context.body !== previousBody) {
      previousBody = snapshot.context.body;
      const body = snapshot.context.body;
      if (body !== "happy" && (body !== "concerned" || context.phase === "blocked"))
        renderer.renderPose(
          body === "sleeping"
            ? "sleep"
            : body === "walking"
              ? "walk-1"
              : body === "running"
                ? "run-1"
                : body === "focused"
                  ? "thinking"
                  : body,
        );
      if (returnTimer) {
        clearTimeout(returnTimer);
        returnTimer = null;
      }
    }
    if (snapshot.context.help !== previousHelp) {
      previousHelp = snapshot.context.help;
      if (snapshot.context.help === "panel") showPanel();
      if (snapshot.context.help === "closed") renderer.hideBubble();
    }
  }
  let previousAction: string | null = null;
  const unbindBehavior = behavior.subscribe(() => {
    if (!("renderPose" in skin) || destroyed || activityBusy) return;
    const state = behavior.getSnapshot();
    if (state.action === "happy" || state.action === "concerned") renderer.renderPose(state.action);
    else if (previousAction === "happy" || previousAction === "concerned")
      renderer.renderPose(context.phase === "blocked" ? "concerned" : "idle");
    previousAction = state.action;
  });
  actor.subscribe(sync);
  actor.start();
  document.addEventListener("visibilitychange", onVisibilityChange);
  motionQuery?.addEventListener("change", onMotionPreferenceChange);
  window.addEventListener("resize", onResize);
  window.addEventListener("pointermove", onCursorMove, { passive: true });
  window.addEventListener("blur", onCursorLeave);
  document.documentElement.addEventListener("pointerleave", onCursorLeave);
  renderer.renderPose(context.phase === "blocked" ? "concerned" : "idle");
  const delay = config.appearanceDelayMs ?? (config.hostId.includes("docs") ? 12000 : 8000);
  function scheduleEntrance(): void {
    if (entranceTimer || appeared || destroyed || preferences.hidden || context.phase === "loading")
      return;
    if (entranceReady) {
      resumeEntrance();
      return;
    }
    entranceTimer = setTimeout(() => {
      entranceTimer = null;
      entranceReady = true;
      resumeEntrance();
    }, delay);
  }
  function resumeEntrance(): void {
    if (
      !entranceReady ||
      appeared ||
      destroyed ||
      preferences.hidden ||
      context.phase === "loading" ||
      isPaused()
    )
      return;
    sendMachine({ type: "APPEAR" });
    if (actor.getSnapshot().value === "visible") {
      appeared = true;
      void requestPlacement().then((ok) => {
        if (destroyed || ok === undefined) return;
        sync(actor.getSnapshot());
        if (
          ok &&
          preferences.firstVisit &&
          context.phase !== "blocked" &&
          !isPaused() &&
          !preferences.hidden
        ) {
          renderer.showBubble(
            {
              text: `I'm ${displayName}. Drag me to move. Click me for help with this page.`,
              type: "intro",
              actions: [{ id: "show-tips", label: "Show tips" }],
              focus: false,
            },
            renderer.petAnchor,
          );
        }
      });

      const scheduleActivity = () => {
        if (destroyed) return;
        tickTimer = setTimeout(
          () => {
            if (
              destroyed ||
              preferences.motionPaused ||
              reducedMotion() ||
              isPaused() ||
              preferences.hidden ||
              renderer.isBubbleOpen() ||
              document.hidden
            ) {
              scheduleActivity();
              return;
            }
            if (
              preferences.movement === "roam" &&
              (context.phase === "ready" || context.phase === "empty")
            ) {
              const choice = random();
              if (!("renderPose" in skin)) {
                if (choice < 0.4 && !behavior.getState().action) startWalking(false);
              } else if (anchors.length && choice < 0.08) showJetpack();
              else if (anchors.length && choice < 0.18) showTrick();
              else if (choice < 0.65) startWalking(false);
              else {
                const activity = pickLocalActivity(context.phase, lastLocalActivity, random());
                if (activity) startLocalActivity(activity);
              }
            }
            if (
              (context.phase === "ready" || context.phase === "empty") &&
              actor.getSnapshot().value === "visible" &&
              appeared &&
              !activityBusy &&
              !renderer.isBubbleOpen() &&
              canShowProactiveTip(
                preferences,
                tipStates,
                actor.getSnapshot().context.lastTipTime,
                actor.getSnapshot().context.tipCount,
              )
            ) {
              const tip = selectTip(
                tips,
                context,
                preferences,
                tipStates,
                context.hostId.includes("docs"),
              );
              if (tip) {
                sendMachine({ type: "TIP_READY", tipId: tip.id, content: tip.content });
                if (actor.getSnapshot().context.currentTipId === tip.id) {
                  tipStates.set(tip.id, {
                    ruleId: tip.id,
                    count: (tipStates.get(tip.id)?.count ?? 0) + 1,
                    shownAt: Date.now(),
                    dismissed: false,
                  });
                  renderer.showBubble(
                    {
                      text: tip.content,
                      type: "tip",
                      actions: [{ id: "show-tips", label: "Show tips" }],
                    },
                    renderer.petAnchor,
                  );
                }
              }
            }
            scheduleActivity();
          },
          12000 + random() * 8000,
        );
      };
      scheduleActivity();
    }
  }
  scheduleEntrance();

  function setPreferences(next: Partial<PetPreferences>): void {
    const safe: Partial<PetPreferences> = {};
    if (next.movement === "roam" || next.movement === "dock") safe.movement = next.movement;
    if (typeof next.tips === "boolean") safe.tips = next.tips;
    if (typeof next.firstVisit === "boolean") safe.firstVisit = next.firstVisit;
    if (typeof next.hidden === "boolean") safe.hidden = next.hidden;
    if (typeof next.motionPaused === "boolean") safe.motionPaused = next.motionPaused;
    safe.proactiveAi = false;
    if (Array.isArray(next.dismissedTips))
      safe.dismissedTips = next.dismissedTips
        .filter((id): id is string => typeof id === "string")
        .slice(-100);
    if (destroyed) return;
    const position = readDockPosition(next.dockPosition);
    if (position) safe.dockPosition = position;
    preferences = { ...preferences, ...safe };
    if (position) {
      safeDock = position;
      behavior.place(position);
    }
    savePreferences(config.hostId, preferences, config.storagePrefix);
    if (preferences.motionPaused || preferences.hidden) {
      cancelActivity();
      renderer.stopWalkAnimation();
      renderer.renderPose("idle");
    }
    sendMachine({ type: "SET_PREFS", prefs: safe });
    if (preferences.hidden) {
      cancelAsk();
      renderer.hide();
      sendMachine({ type: "BUBBLE_DISMISS" });
    } else if (safe.hidden === false) {
      sendMachine({ type: "SHOW" });
      scheduleEntrance();
    }
  }
  function eventKey(event: PetEvent): string | null {
    if (!event.eventId || !["task.started", "task.completed", "task.failed"].includes(event.type))
      return null;
    return `${event.type}:${event.eventId}`;
  }
  const available = () =>
    "renderPose" in skin ? ["happy", "concerned"] : behavior.getAvailableActions();
  return {
    getState: behavior.getState,
    getPersonality: behavior.getPersonality,
    getInteractionMemory: behavior.getInteractionMemory,
    getAvailableActions: available,
    feel: (name) => !destroyed && behavior.feel(name),
    event: (name) => !destroyed && !("renderPose" in skin) && behavior.event(name),
    getCapabilities: () =>
      "renderPose" in skin
        ? { actions: available(), bones: [], parts: [], expressions: [], outfits: [] }
        : getControls(skin),
    getEnvironment: world.getEnvironment,
    observe: world.observe,
    command(command) {
      if (destroyed) return false;
      if (!("renderPose" in skin)) return renderer.command(command);
      if (command.reset) behavior.clearAction();
      if (command.action === "happy" || command.action === "concerned")
        return behavior.playClip(command.action, command.duration ?? 1800);
      return command.reset === true;
    },
    setSkin(value, settings = config.behavior) {
      if (destroyed) return;
      const next = "renderPose" in value ? value : readSkin(value);
      const nextBehavior =
        "renderPose" in next ? (settings ?? {}) : resolveSkinBehavior(next, settings);
      cancelActivity(false);
      behavior.setBehavior(nextBehavior);
      behavior.setClips("renderPose" in next ? undefined : next.actions);
      behavior.setAuto(!("renderPose" in next));
      world.setRules("renderPose" in next ? {} : (next.world ?? {}));
      renderer.setSkin(next);
      skin = next;
      sync(actor.getSnapshot());
      if (appeared && !drag) void requestPlacement(true);
    },
    setPlaces(next) {
      if (!destroyed) world.setPlaces(next);
    },
    setAnchors(next) {
      if (!destroyed)
        anchors = next
          .filter(
            (anchor) =>
              anchor &&
              typeof anchor.id === "string" &&
              Number.isFinite(anchor.point?.x) &&
              Number.isFinite(anchor.point?.y),
          )
          .slice(0, 8);
    },
    setContext(next: PetContext) {
      const valid = validateContext(next);
      if (!valid || valid.hostId !== config.hostId || valid.revision < context.revision) return;
      if (destroyed || contextsEqual(context, valid)) return;
      const revisionChanged = valid.revision > context.revision || valid.pageId !== context.pageId;
      const phaseChanged = context.phase !== valid.phase;
      if (
        revisionChanged ||
        (phaseChanged && ["blocked", "running", "error"].includes(valid.phase))
      )
        cancelActivity(false);
      cancelAsk();
      context = valid;
      sendMachine({ type: "SET_CONTEXT", ctx: valid });
      if (phaseChanged && valid.phase === "error") {
        if ("renderPose" in skin) behavior.playClip("concerned", 1800);
        else behavior.event("task.error");
      }
      scheduleEntrance();
      if (revisionChanged && appeared && !activityBusy && !drag) void requestPlacement(true);
      if (!aiAbort && actor.getSnapshot().context.help === "panel" && renderer.isBubbleOpen())
        showPanel();
    },
    setLayout(next) {
      const normalized = validLayout(next);
      if (layoutsEqual(layout, normalized)) return;
      layout = normalized;
      sendMachine({ type: "SET_LAYOUT", layout });
      refreshBounds();
    },
    setSuppressed(key, value) {
      if (!key || key.length > 64) return;
      if (value) {
        cancelActivity();
        renderer.stopWalkAnimation();
        renderer.renderPose("idle");
      }
      sendMachine({ type: "SET_SUPPRESSED", key, value });
      updatePause();
    },
    send(event) {
      if (destroyed) return;
      const key = eventKey(event);
      if (key && seenEvents.has(key)) return;
      if (key) {
        seenEvents.add(key);
        if (seenEvents.size > 200) seenEvents.delete(seenEvents.values().next().value ?? key);
      }
      const map: Record<string, PetMachineEvent["type"]> = {
        "pet.click": "PET_CLICKED",
        "pet.pat": "PET_PAT",
        "bubble.dismiss": "BUBBLE_DISMISS",
        "overlay.open": "OVERLAY_OPEN",
        "overlay.close": "OVERLAY_CLOSE",
        "text.entry": "TEXT_ENTRY_START",
        "text.exit": "TEXT_ENTRY_END",
        "print.start": "PRINT_START",
        "print.end": "PRINT_END",
        "task.started": "TASK_STARTED",
        "task.completed": "TASK_COMPLETED",
        "task.failed": "TASK_FAILED",
        "page.changed": "PAGE_CHANGED",
      };
      const type = map[event.type];
      if (!type) return;
      if (event.type === "page.changed") {
        cancelAsk();
        sendMachine({ type: "BUBBLE_DISMISS" });
        cancelActivity(false);
        if (
          !preferences.hidden &&
          !preferences.motionPaused &&
          !isPaused() &&
          !reducedMotion() &&
          appeared
        ) {
          renderer.setExpression("curious");
          if (returnTimer) clearTimeout(returnTimer);
          returnTimer = setTimeout(() => {
            returnTimer = null;
            if (!destroyed && !activityBusy && !preferences.hidden && !preferences.motionPaused)
              renderer.setExpression(null);
          }, 1200);
        }
      }
      if (["overlay.open", "text.entry", "print.start"].includes(event.type)) {
        if (event.type === "overlay.open") {
          const overlayId = event.eventId ?? "anonymous-overlay";
          if (activeOverlayIds.has(overlayId)) return;
          activeOverlayIds.add(overlayId);
          pauseReasons.add(event.type);
          cancelActivity(false);
          const current = renderer.getPetRect();
          if (
            !safeRect({ x: current.x, y: current.y, width: current.width, height: current.height })
          )
            renderer.hide();
        } else {
          pauseReasons.add(event.type);
          cancelActivity();
        }
      }
      if (["overlay.close", "text.exit", "print.end"].includes(event.type)) {
        if (event.type === "overlay.close") {
          const overlayId = event.eventId ?? "anonymous-overlay";
          if (!activeOverlayIds.delete(overlayId)) return;
          if (activeOverlayIds.size === 0) pauseReasons.delete("overlay.open");
        } else pauseReasons.delete(event.type === "text.exit" ? "text.entry" : "print.start");
      }
      if (
        [
          "overlay.open",
          "overlay.close",
          "text.entry",
          "text.exit",
          "print.start",
          "print.end",
        ].includes(event.type)
      ) {
        updatePause();
        return;
      }
      if (event.type === "bubble.dismiss") cancelAsk();
      sendMachine({
        type,
        ...(event.eventId ? { eventId: event.eventId } : {}),
      } as PetMachineEvent);
    },
    setPreferences,
    getPreferences() {
      return {
        ...preferences,
        dockPosition: preferences.dockPosition ? { ...preferences.dockPosition } : undefined,
      };
    },
    setActions(next) {
      actions = Array.isArray(next) ? next : [];
      if (!aiAbort && actor.getSnapshot().context.help === "panel") showPanel();
    },
    setAi(next) {
      if (ai === next) return;
      cancelAsk();
      ai = next;
      if (actor.getSnapshot().context.help === "panel") showPanel();
    },
    setDisplayName(next) {
      const safe = next.trim().slice(0, 80);
      if (!safe) return;
      displayName = safe;
      renderer.setDisplayName(safe);
    },
    showTrick,
    showJetpack,
    show() {
      setPreferences({ hidden: false });
    },
    hide() {
      cancelAsk();
      cancelActivity();
      renderer.stopWalkAnimation();
      setPreferences({ hidden: true });
      sendMachine({ type: "HIDE" });
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      pointerLook.destroy();
      window.removeEventListener("pointermove", onCursorMove);
      window.removeEventListener("blur", onCursorLeave);
      document.documentElement.removeEventListener("pointerleave", onCursorLeave);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKeyDown);
      renderer.petAnchor.removeEventListener("pointerdown", onPointerDown);
      renderer.petAnchor.removeEventListener("pointermove", onPointerMove);
      renderer.petAnchor.removeEventListener("pointerup", onPointerUp);
      renderer.petAnchor.removeEventListener("pointercancel", onPointerCancel);
      renderer.petAnchor.removeEventListener("lostpointercapture", onLostPointerCapture);
      if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
      cancelAsk();
      cancelActivity();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      motionQuery?.removeEventListener("change", onMotionPreferenceChange);
      if (entranceTimer) clearTimeout(entranceTimer);
      if (tickTimer) clearTimeout(tickTimer);
      if (returnTimer) clearTimeout(returnTimer);
      world.destroy();
      actor.stop();
      unbindBehavior();
      behavior.stop();
      renderer.destroy();
    },
  };
}
