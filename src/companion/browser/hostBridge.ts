import type { PetController, PetEvent } from "../core/types.js";

const bridgedSignals = new Set<PetEvent["type"]>([
  "overlay.open",
  "overlay.close",
  "text.entry",
  "text.exit",
  "print.start",
  "print.end",
  "task.started",
  "task.completed",
  "task.failed",
]);
const overlaySelector =
  "dialog[open], [role='dialog'], [role='alertdialog'], [data-slot='sheet-content'], [data-radix-dialog-content]";
type OverlaySource = "dom" | "explicit";

export interface PetHostBridge {
  setRoute(route: string): void;
  destroy(): void;
}

export interface PetHostBridgeOptions {
  signalName?: string;
  onEvent?: (event: PetEvent) => void;
}

export function createPetHostBridge(
  controller: PetController,
  target: Window = window,
  options: PetHostBridgeOptions = {},
): PetHostBridge {
  const seenTasks = new Set<string>();
  const overlaySources = new Map<string, Set<OverlaySource>>();
  const overlays = new Map<Element, string>();
  const elementIds = new WeakMap<Element, string>();
  let nextOverlayId = 0;
  let lastRoute = "";
  let frame: number | null = null;
  let destroyed = false;

  const send = (event: PetEvent, key: string) => {
    const oneTime =
      Boolean(event.eventId) &&
      (event.type === "task.started" ||
        event.type === "task.completed" ||
        event.type === "task.failed");
    if (oneTime) {
      if (seenTasks.has(key)) return;
      seenTasks.add(key);
      if (seenTasks.size > 256) seenTasks.delete(seenTasks.values().next().value ?? key);
    }
    controller.send(event);
    options.onEvent?.(event);
  };
  const setOverlaySource = (id: string, source: OverlaySource, open: boolean) => {
    const sources = overlaySources.get(id) ?? new Set<OverlaySource>();
    const wasOpen = sources.size > 0;
    if (open) sources.add(source);
    else sources.delete(source);
    if (sources.size) overlaySources.set(id, sources);
    else overlaySources.delete(id);
    if (wasOpen === sources.size > 0) return;
    send(
      { type: open ? "overlay.open" : "overlay.close", eventId: id },
      `overlay:${id}:${open ? "open" : "close"}`,
    );
  };
  const overlayId = (element: Element) => {
    let id = elementIds.get(element);
    const declared =
      (element as HTMLElement).getAttribute?.("data-pet-overlay-id") || (element as HTMLElement).id;
    if (!id) {
      id = declared || `dom-overlay-${++nextOverlayId}`;
      elementIds.set(element, id);
    }
    return id;
  };
  const isVisible = (element: Element) => {
    const rect = (element as HTMLElement).getBoundingClientRect();
    return (
      rect.width > 0 && rect.height > 0 && target.getComputedStyle(element).visibility !== "hidden"
    );
  };
  const measureOverlays = () => {
    frame = null;
    if (destroyed) return;
    const current = new Set<Element>();
    target.document.querySelectorAll(overlaySelector).forEach((element) => {
      if (!element.closest("[data-pet-container], [data-pet-host]") && isVisible(element))
        current.add(element);
    });
    const currentIds = new Set([...current].map(overlayId));
    const previousIds = new Set(overlays.values());
    for (const id of currentIds) {
      if (!previousIds.has(id)) setOverlaySource(id, "dom", true);
    }
    for (const id of previousIds) {
      if (!currentIds.has(id)) setOverlaySource(id, "dom", false);
    }
    overlays.clear();
    for (const [element, id] of [...current].map(
      (element) => [element, overlayId(element)] as const,
    ))
      overlays.set(element, id);
  };
  const queueMeasure = () => {
    if (frame === null) frame = target.requestAnimationFrame(measureOverlays);
  };
  const onSignal = (event: Event) => {
    const detail = (
      event as CustomEvent<{
        type?: PetEvent["type"];
        eventId?: string;
        payload?: Record<string, unknown>;
      }>
    ).detail;
    if (!detail?.type || !bridgedSignals.has(detail.type)) return;
    if (detail.type === "overlay.open" || detail.type === "overlay.close") {
      const id =
        typeof detail.payload?.overlayId === "string" ? detail.payload.overlayId : detail.eventId;
      if (!id) return;
      setOverlaySource(id, "explicit", detail.type === "overlay.open");
      return;
    }
    const key = detail.eventId
      ? `${detail.type}:${detail.eventId}`
      : `${detail.type}:${JSON.stringify(detail.payload ?? null)}`;
    send(
      {
        type: detail.type,
        ...(detail.eventId ? { eventId: detail.eventId } : {}),
        ...(detail.payload ? { payload: detail.payload } : {}),
      },
      key,
    );
  };
  const onMutations = (records: MutationRecord[]) => {
    const relevant = records.some((record) => {
      const targetElement = record.target.nodeType === 1 ? (record.target as Element) : null;
      if (targetElement?.closest("[data-pet-container], [data-pet-host]")) return false;
      return (
        record.type === "attributes" ||
        [...record.addedNodes, ...record.removedNodes].some(
          (node) =>
            !(
              node.nodeType === 1 &&
              (node as Element).closest("[data-pet-container], [data-pet-host]")
            ),
        )
      );
    });
    if (
      records.some(
        (record) =>
          record.attributeName === "open" && (record.target as Element).localName === "dialog",
      )
    ) {
      if (frame !== null) target.cancelAnimationFrame(frame);
      measureOverlays();
    } else if (relevant) queueMeasure();
  };
  const MutationObserverCtor = (target as Window & { MutationObserver: typeof MutationObserver })
    .MutationObserver;
  const observer = new MutationObserverCtor(onMutations);
  observer.observe(target.document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["class", "style", "aria-hidden", "data-state", "open"],
  });
  target.addEventListener(options.signalName ?? "pet:signal", onSignal);
  target.addEventListener("resize", queueMeasure);
  target.addEventListener("scroll", queueMeasure, { passive: true });
  measureOverlays();

  return {
    setRoute(route: string) {
      if (destroyed || !route || route === lastRoute) return;
      lastRoute = route;
      send({ type: "page.changed", eventId: `route:${route}` }, `route:${route}`);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      for (const [id, sources] of overlaySources) {
        if (sources.has("dom")) setOverlaySource(id, "dom", false);
        if (sources.has("explicit")) setOverlaySource(id, "explicit", false);
      }
      observer.disconnect();
      target.removeEventListener(options.signalName ?? "pet:signal", onSignal);
      target.removeEventListener("resize", queueMeasure);
      target.removeEventListener("scroll", queueMeasure);
      if (frame !== null) target.cancelAnimationFrame(frame);
    },
  };
}
