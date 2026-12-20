import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { createBrowserPet } from "../browser/lifecycle.js";
import type {
  PetConfig,
  PetContext,
  PetController,
  PetEvent,
  PetPreferences,
} from "../core/types.js";

export interface PetReactProps {
  hostId: string;
  skin: PetConfig["skin"];
  behavior?: PetConfig["behavior"];
  storagePrefix?: string;
  context: PetContext;
  preferences?: Partial<PetPreferences>;
  tips?: PetConfig["tips"];
  actions?: PetConfig["actions"];
  ai?: PetConfig["ai"];
  layout?: PetConfig["layout"];
  appearanceDelayMs?: number;
  onReady?: (controller: PetController) => void;
  className?: string;
  style?: React.CSSProperties;
  displayName?: string;
  labels?: PetConfig["labels"];
  topics?: PetConfig["topics"];
  animationHooks?: PetConfig["animationHooks"];
}

const controllers = new Map<string, PetController>();
const listeners = new Map<string, Set<() => void>>();
function notify(hostId: string): void {
  listeners.get(hostId)?.forEach((listener) => {
    listener();
  });
}

export function Pet({
  hostId,
  skin,
  behavior,
  storagePrefix,
  context,
  preferences,
  tips,
  actions,
  ai,
  layout,
  appearanceDelayMs,
  onReady,
  className,
  style,
  displayName,
  labels,
  topics,
  animationHooks,
}: PetReactProps): React.ReactNode {
  const mountRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<PetController | null>(null);
  const appliedSkin = useRef({ skin, behavior });

  // The controller owns its lifetime for one host. Mutable inputs are sent
  // through the focused update effects below so a render never resets the pet.
  // biome-ignore lint/correctness/useExhaustiveDependencies: recreating on prop changes resets saved movement and active work
  useEffect(() => {
    if (!mountRef.current) return;

    const controller = createBrowserPet({
      mount: mountRef.current,
      hostId,
      skin,
      behavior,
      storagePrefix,
      context,
      tips,
      actions,
      ai,
      layout,
      preferences,
      appearanceDelayMs,
      displayName,
      labels,
      topics,
      animationHooks,
    });

    controllerRef.current = controller;
    appliedSkin.current = { skin, behavior };
    controllers.set(hostId, controller);
    notify(hostId);
    onReady?.(controller);

    return () => {
      controller.destroy();
      if (controllers.get(hostId) === controller) controllers.delete(hostId);
      notify(hostId);
      controllerRef.current = null;
    };
    // Only run on mount/unmount - context updates are handled separately
  }, [hostId]);

  useEffect(() => {
    if (
      controllerRef.current &&
      (appliedSkin.current.skin !== skin || appliedSkin.current.behavior !== behavior)
    ) {
      controllerRef.current.setSkin(skin, behavior ?? {});
      appliedSkin.current = { skin, behavior };
    }
  }, [skin, behavior]);

  useEffect(() => {
    if (controllerRef.current) {
      controllerRef.current.setContext(context);
    }
  }, [context]);

  useEffect(() => {
    if (controllerRef.current && layout) {
      controllerRef.current.setLayout(layout);
    }
  }, [layout]);

  useEffect(() => {
    if (controllerRef.current && preferences) {
      controllerRef.current.setPreferences(preferences);
    }
  }, [preferences]);

  useEffect(() => {
    controllerRef.current?.setActions(actions);
  }, [actions]);
  useEffect(() => {
    controllerRef.current?.setAi(ai);
  }, [ai]);
  useEffect(() => {
    if (displayName) controllerRef.current?.setDisplayName(displayName);
  }, [displayName]);

  return (
    <div
      ref={mountRef}
      className={className}
      style={{
        position: "fixed",
        inset: 0,
        pointerEvents: "none",
        zIndex: "var(--pet-layer, 40)",
        ...style,
      }}
      data-pet-host={hostId}
    />
  );
}

export type { PetReactProps as PetProps };

export function usePet(_hostId: string): {
  send: (event: PetEvent) => void;
  show: () => void;
  hide: () => void;
  setPreferences: (prefs: Partial<PetPreferences>) => void;
  setContext: (ctx: PetContext) => void;
  controller: PetController | null;
} {
  const hostId = _hostId;
  const subscribe = useCallback(
    (listener: () => void) => {
      const set = listeners.get(hostId) ?? new Set<() => void>();
      set.add(listener);
      listeners.set(hostId, set);
      return () => {
        set.delete(listener);
        if (!set.size) listeners.delete(hostId);
      };
    },
    [hostId],
  );
  const controller = useSyncExternalStore(
    subscribe,
    () => controllers.get(hostId) ?? null,
    () => null,
  );
  const controllerRef = useRef<PetController | null>(controller);
  controllerRef.current = controller;

  const send = useCallback((event: PetEvent) => {
    controllerRef.current?.send(event);
  }, []);

  const show = useCallback(() => {
    controllerRef.current?.show();
  }, []);

  const hide = useCallback(() => {
    controllerRef.current?.hide();
  }, []);

  const setPreferences = useCallback((prefs: Partial<PetPreferences>) => {
    controllerRef.current?.setPreferences(prefs);
  }, []);

  const setContext = useCallback((ctx: PetContext) => {
    controllerRef.current?.setContext(ctx);
  }, []);

  return {
    send,
    show,
    hide,
    setPreferences,
    setContext,
    controller,
  };
}
