import { createPetState } from "@hkgonebad/pet/behavior";
import { readSkin } from "@hkgonebad/pet/skin";
import { createActor, type SnapshotFrom } from "xstate";
import { validateContext } from "../core/context.js";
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
  TipRule,
} from "../core/types.js";
import { createHeldMotion } from "./heldMotion.js";
import { type LocalActivity, localActivities, pickLocalActivity } from "./localActivities.js";
import { movePet } from "./move.js";
import { peekPoint } from "./peek.js";
import { placeNearDrop, readPlaces } from "./places.js";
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
    config.behavior ?? ("behavior" in skin ? skin.behavior : undefined),
  );
  behavior.setClips("renderPose" in skin ? undefined : skin.actions);
  behavior.setAuto(!("renderPose" in skin));
  behavior.start();
  const instanceId = `pet-${config.hostId}-${Math.random().toString(36).slice(2)}`;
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
  let anchors: PetAnchor[] = [];
  let lastDropReaction = -Infinity;
  let safeDock = preferences.dockPosition;
  const animationHooks = config.animationHooks;
  let aiAbort: AbortController | null = null;
  let activityFrameOwner: AbortController | null = null;
  let activityCleanupInProgress = false;
  let activeRequestId = 0;
  const pauseReasons = new Set<string>();
  const activeOverlayIds = new Set<string>();
  if (document.hidden) pauseReasons.add("tab");
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
    pauseReasons.add("reduced-motion");
  const onVisibilityChange = () => {
    if (document.hidden) pauseReasons.add("tab");
    else pauseReasons.delete("tab");
    if (document.hidden) cancelActivity();
    sendMachine({ type: document.hidden ? "TAB_HIDDEN" : "TAB_VISIBLE" });
    if (pauseReasons.size) sendMachine({ type: "SUSPEND" });
  };
  const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const onMotionPreferenceChange = (event: MediaQueryListEvent) => {
    if (event.matches) {
      pauseReasons.add("reduced-motion");
      cancelActivity();
    } else {
      pauseReasons.delete("reduced-motion");
      if (!pauseReasons.size) sendMachine({ type: "RESUME" });
    }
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
  const tipStates = new Map<string, { ruleId: string; shownAt: number; dismissed: boolean }>();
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
      activeRequestId += 1;
      aiAbort?.abort();
      aiAbort = null;
      const tipId = actor.getSnapshot().context.currentTipId;
      if (tipId)
        setPreferences({ dismissedTips: [...preferences.dismissedTips, tipId].slice(-100) });
      renderer.hideBubble();
      sendMachine({ type: "BUBBLE_DISMISS" });
    },
    onAsk: ask,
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
    safe(() => setFlightRotation(null));
    if (ownsFrame) safe(() => emitActivityFrame("idle", 1, true));
    const dock = currentSafePosition ?? safeDock;
    if (!completed && restoreDock && !destroyed && dock)
      safe(() => renderer.setPosition(dock.x, dock.y));
    safe(() => renderer.renderPose(pose ?? "idle"));
    activityCleanupInProgress = false;
  }
  function setFlightRotation(angle: number | null): void {
    (
      renderer as unknown as { setFlightRotation?: (value: number | null) => void }
    ).setFlightRotation?.(angle);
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
        !pauseReasons.size &&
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
  const onCursorMove = (event: PointerEvent) => pointerLook.move(event);
  const heldMotion = createHeldMotion((frame) => renderer.setHeldMotion(frame));
  const onCursorLeave = () => pointerLook.stop();
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || destroyed || (renderer.isBubbleOpen() && !renderer.isPassiveBubble()))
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
    heldMotion.move(event.clientX, event.clientY);
    renderer.dismissForDrag();
    renderer.setDragging(true);
    const rect = renderer.getPetRect();
    const candidate = {
      x: Math.max(
        8,
        Math.min(window.innerWidth - rect.width - 8, drag.originX + event.clientX - drag.startX),
      ),
      y: Math.max(
        8,
        Math.min(window.innerHeight - rect.height - 8, drag.originY + event.clientY - drag.startY),
      ),
    };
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
    return pauseReasons.has("reduced-motion");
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
          if (!peeking) setFlightRotation(angle);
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
      setFlightRotation(null);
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
      setFlightRotation(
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
    } else if (event.key === "Escape" && activityBusy) {
      cancelActivity();
    }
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
  function actionIds(): string[] {
    return context.actionIds;
  }
  function showPanel(
    text = context.phase === "blocked"
      ? "This task needs your help before it can continue."
      : `I'm ${displayName}. I can help with this page.`,
    type: BubbleContent["type"] = "panel",
    allowAsk = false,
  ): void {
    cancelActivity(false);
    renderer.showBubble(
      {
        text,
        type,
        focus: true,
        allowAsk,
        actions: [
          { id: "help-page", label: "Help with this page" },
          ...(ai && context.ai === "ready" ? [{ id: "ask-pet", label: `Ask ${displayName}` }] : []),
          { id: "play", label: "Play" },
          { id: "show-trick", label: "Show a trick" },
          { id: "settings", label: "Pet settings" },
        ],
      },
      renderer.petAnchor,
    );
  }
  function handleAction(id: string): void {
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
      activeRequestId += 1;
      aiAbort?.abort();
      aiAbort = null;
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
    if (id === "play") {
      const paused = preferences.motionPaused || pauseReasons.has("reduced-motion");
      renderer.showBubble(
        {
          text: paused
            ? "Motion is paused. Resume in Pet settings to play."
            : "Pick a little break. These are local tricks, not tasks. Escape stops play.",
          type: "panel",
          focus: true,
          choices: true,
          actions: paused
            ? [{ id: "settings", label: "Pet settings" }]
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
            { id: "hide", label: `Hide ${displayName}` },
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
    const action = actions.find((item) => item.id === id);
    if (action && actionIds().includes(id)) void Promise.resolve(action.handler());
  }
  async function ask(question: string): Promise<void> {
    if (!ai || context.ai !== "ready") {
      renderer.showBubble(
        {
          text: "AI help isn't available right now. I can still show the guide.",
          type: "unavailable",
        },
        renderer.petAnchor,
      );
      return;
    }
    const revision = context.revision;
    const requestId = ++activeRequestId;
    sendMachine({ type: "REQUEST_HELP" });
    aiAbort?.abort();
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
    let timeout: ReturnType<typeof setTimeout> | null = null;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    let timedOut = false;
    let streamFailed = false;
    const isCurrent = () =>
      !destroyed &&
      aiAbort === controller &&
      activeRequestId === requestId &&
      context.revision === revision;
    const isActive = () => isCurrent() && !controller.signal.aborted;
    try {
      timeout = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 10000);
      let streamedText = "";
      const streamEvents = ai.askStream
        ? ai.askStream(
            {
              question: question.slice(0, 500),
              pageId: context.pageId,
              contextRevision: revision,
              topicIds: context.topicIds,
            },
            controller.signal,
            (event) => {
              if (isActive() && event.type === "text" && event.text) {
                streamedText += event.text;
                renderer.updateBubble(streamedText);
              }
              if (isActive() && event.type === "error") {
                streamFailed = true;
                controller.abort();
              }
            },
          )
        : null;
      const answer = await Promise.race([
        streamEvents ??
          (ai.ask
            ? ai.ask(
                {
                  question: question.slice(0, 500),
                  pageId: context.pageId,
                  contextRevision: revision,
                  topicIds: context.topicIds,
                },
                controller.signal,
              )
            : Promise.reject(new Error("AI streaming is unavailable."))),
        new Promise<never>((_, reject) => {
          settleTimer = setTimeout(() => reject(new Error("AI help timed out.")), 10000);
        }),
      ]);
      if (isActive()) {
        const text =
          "text" in answer && typeof answer.text === "string" ? answer.text : streamedText;
        if (!text.trim()) throw new Error("The help service returned no answer text.");
        sendMachine({ type: "AI_RESPONSE", text });
        renderer.showBubble({ text, type: "answer" }, renderer.petAnchor);
      }
    } catch {
      if (isCurrent()) {
        sendMachine({ type: "AI_ERROR" });
        renderer.showBubble(
          {
            text: timedOut
              ? "The help request timed out. The local page guide is still available."
              : streamFailed
                ? "The help stream ended with an error. Try the local page guide instead."
                : "The help request stopped. The local page guide is still available.",
            type: "answer",
          },
          renderer.petAnchor,
        );
      }
    } finally {
      if (timeout) clearTimeout(timeout);
      if (settleTimer) clearTimeout(settleTimer);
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
    if (preferences.motionPaused || pauseReasons.has("reduced-motion")) return "motion is paused";
    if (pauseReasons.size) return "the page is paused";
    if (activityBusy) return "another activity is running";
    if (!allowOwnBubble && renderer.isBubbleOpen()) return "the help panel is open";
    if (snapshot.value !== "visible" && snapshot.value !== "held")
      return "the pet is not available";
    if (Object.values(snapshot.context.suppressed).some(Boolean))
      return "the host temporarily paused play";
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
        !layout.exclusions.some((e) => {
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
    return layout.exclusions.every((entry) => {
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
    const placed = await renderer.positionNearEdge(layout.zones, layout.exclusions);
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
      const previous = points[index - 1]!;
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
      renderer.setPlaceNote(place.message);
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
    const hardPause = [...pauseReasons].some((reason) => reason !== "reduced-motion");
    const visible =
      (snapshot.value === "visible" || snapshot.value === "held") &&
      !preferences.hidden &&
      hasPlacement &&
      !hardPause &&
      !Object.values(snapshot.context.suppressed).some(Boolean);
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
    const motionPaused = preferences.motionPaused || pauseReasons.has("reduced-motion") || !visible;
    behavior.setPaused(motionPaused);
    behavior.suspend(
      activityBusy ||
        !!drag ||
        context.phase === "blocked" ||
        pauseReasons.size > 0 ||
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
      pauseReasons.has("reduced-motion") ||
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
    entranceTimer = setTimeout(() => {
      entranceTimer = null;
      if (destroyed || preferences.hidden || context.phase === "loading") return;
      sendMachine({ type: "APPEAR" });
      if (actor.getSnapshot().value === "visible") {
        appeared = true;
        void requestPlacement().then((ok) => {
          if (destroyed || ok === undefined) return;
          sync(actor.getSnapshot());
          if (ok && preferences.firstVisit && context.phase !== "blocked") {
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
        if (appeared && preferences.firstVisit === false) {
          /* introduction was already handled */
        }
        const scheduleActivity = () => {
          if (destroyed) return;
          tickTimer = setTimeout(
            () => {
              if (
                destroyed ||
                preferences.motionPaused ||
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
                if (anchors.length && choice < 0.08) showJetpack();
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
    }, delay);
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
    const position = readDockPosition(next.dockPosition);
    if (position) safe.dockPosition = position;
    preferences = { ...preferences, ...safe };
    if (position) safeDock = position;
    savePreferences(config.hostId, preferences, config.storagePrefix);
    if (preferences.motionPaused || preferences.hidden) {
      cancelActivity();
      renderer.stopWalkAnimation();
      renderer.renderPose("idle");
    }
    sendMachine({ type: "SET_PREFS", prefs: safe });
    if (preferences.hidden) renderer.hide();
  }
  function eventKey(event: PetEvent): string | null {
    if (!event.eventId || !["task.started", "task.completed", "task.failed"].includes(event.type))
      return null;
    return `${event.type}:${event.eventId}`;
  }
  return {
    command(command) {
      if (destroyed) return false;
      if (!("renderPose" in skin)) return renderer.command(command);
      if (command.reset) behavior.clearAction();
      if (command.action === "happy" || command.action === "concerned")
        return behavior.playClip(command.action, 1800);
      return command.reset === true;
    },
    setSkin(value) {
      if (destroyed) return;
      const next = "renderPose" in value ? value : readSkin(value);
      cancelActivity(false);
      behavior.setBehavior(
        config.behavior ?? ("behavior" in next ? next.behavior : undefined) ?? {},
      );
      behavior.setClips("renderPose" in next ? undefined : next.actions);
      behavior.setAuto(!("renderPose" in next));
      renderer.setSkin(next);
      skin = next;
      sync(actor.getSnapshot());
      if (appeared && !drag) void requestPlacement(true);
    },
    setPlaces(next) {
      if (!destroyed) places = readPlaces(next);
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
      const revisionChanged = valid.revision > context.revision;
      if (revisionChanged) {
        aiAbort?.abort();
        activeRequestId += 1;
        // A new page stops old actions, not the user's current placement.
        cancelActivity(false);
      } else if (context.phase !== "blocked" && valid.phase === "blocked") {
        cancelActivity(false);
      }
      const phaseChanged = context.phase !== valid.phase;
      context = valid;
      sendMachine({ type: "SET_CONTEXT", ctx: valid });
      if (phaseChanged && valid.phase === "error") {
        if ("renderPose" in skin) behavior.playClip("concerned", 1800);
        else behavior.event("task.error");
      }
      scheduleEntrance();
      if (revisionChanged && appeared && !activityBusy && !drag) void requestPlacement(true);
    },
    setLayout(next) {
      const normalized = validLayout(next);
      if (layoutsEqual(layout, normalized)) return;
      layout = normalized;
      sendMachine({ type: "SET_LAYOUT", layout });
      if (!appeared || drag) return;
      const current = renderer.getPetRect();
      const unsafe = !safeRect({
        x: current.x,
        y: current.y,
        width: current.width,
        height: current.height,
      });
      if (activityBusy) {
        if (unsafe) {
          cancelActivity();
          requestPlacement(true);
        }
        return;
      }
      if (unsafe) requestPlacement(true);
    },
    setSuppressed(key, value) {
      if (!key || key.length > 64) return;
      if (value) {
        cancelActivity();
        renderer.stopWalkAnimation();
        renderer.renderPose("idle");
      }
      sendMachine({ type: "SET_SUPPRESSED", key, value });
      const suppressed = actor.getSnapshot().context.suppressed;
      if (Object.values(suppressed).some(Boolean)) sendMachine({ type: "SUSPEND" });
      else sendMachine({ type: "RESUME" });
    },
    send(event) {
      if (destroyed) return;
      const key = eventKey(event);
      if (key && seenEvents.has(key)) return;
      if (key) {
        seenEvents.add(key);
        if (seenEvents.size > 200) seenEvents.delete(seenEvents.values().next().value!);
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
        aiAbort?.abort();
        activeRequestId += 1;
        cancelActivity(false);
        if (!preferences.hidden && !preferences.motionPaused && !pauseReasons.size && appeared) {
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
      sendMachine({
        type,
        ...(event.eventId ? { eventId: event.eventId } : {}),
      } as PetMachineEvent);
      if (pauseReasons.size) sendMachine({ type: "SUSPEND" });
      else if (["overlay.close", "text.exit", "print.end"].includes(event.type))
        sendMachine({ type: "RESUME" });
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
    },
    setAi(next) {
      activeRequestId += 1;
      aiAbort?.abort();
      ai = next;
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
      sendMachine({ type: "SHOW" });
      if (!appeared) scheduleEntrance();
    },
    hide() {
      aiAbort?.abort();
      activeRequestId += 1;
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
      aiAbort?.abort();
      activeRequestId += 1;
      cancelActivity();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      motionQuery?.removeEventListener("change", onMotionPreferenceChange);
      if (entranceTimer) clearTimeout(entranceTimer);
      if (tickTimer) clearInterval(tickTimer);
      if (returnTimer) clearTimeout(returnTimer);
      actor.stop();
      unbindBehavior();
      behavior.stop();
      renderer.destroy();
    },
  };
}
