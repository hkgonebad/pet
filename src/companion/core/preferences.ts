import type { PetPreferences } from "./types.js";

const STORAGE_PREFIX = "pet:";
const CURRENT_VERSION = 1;

interface StoredPreferences {
  version: number;
  movement: PetPreferences["movement"];
  tips: boolean;
  firstVisit: boolean;
  hidden: boolean;
  motionPaused: boolean;
  proactiveAi?: boolean;
  dismissedTips: string[];
  dockPosition?: { x: number; y: number };
}

function getStorageKey(hostId: string, prefix = STORAGE_PREFIX): string {
  return `${prefix}${hostId}:prefs`;
}

export function readDockPosition(value: unknown): PetPreferences["dockPosition"] {
  if (!value || typeof value !== "object") return;
  const point = value as { x?: unknown; y?: unknown };
  if (
    typeof point.x === "number" &&
    Number.isFinite(point.x) &&
    point.x >= 0 &&
    typeof point.y === "number" &&
    Number.isFinite(point.y) &&
    point.y >= 0
  )
    return { x: point.x, y: point.y };
}

export function loadPreferences(hostId: string, prefix = STORAGE_PREFIX): PetPreferences | null {
  try {
    const raw = localStorage.getItem(getStorageKey(hostId, prefix));
    if (!raw) return null;
    const data = JSON.parse(raw) as StoredPreferences;
    if (data.version !== CURRENT_VERSION) return null;
    return {
      movement: data.movement === "dock" ? "dock" : "roam",
      tips: Boolean(data.tips),
      firstVisit: Boolean(data.firstVisit),
      hidden: Boolean(data.hidden),
      motionPaused: Boolean(data.motionPaused),
      proactiveAi: false,
      dismissedTips: Array.isArray(data.dismissedTips) ? data.dismissedTips.slice(0, 100) : [],
      dockPosition: readDockPosition(data.dockPosition),
    };
  } catch {
    return null;
  }
}

export function savePreferences(
  hostId: string,
  prefs: PetPreferences,
  prefix = STORAGE_PREFIX,
): void {
  try {
    const data: StoredPreferences = {
      version: CURRENT_VERSION,
      movement: prefs.movement,
      tips: prefs.tips,
      firstVisit: prefs.firstVisit,
      hidden: prefs.hidden,
      motionPaused: prefs.motionPaused,
      proactiveAi: prefs.proactiveAi,
      dismissedTips: prefs.dismissedTips,
      dockPosition: prefs.dockPosition,
    };
    localStorage.setItem(getStorageKey(hostId, prefix), JSON.stringify(data));
  } catch {
    // storage full or blocked - fail silently, use in-memory fallback
  }
}

export function dismissTip(hostId: string, tipId: string, current: PetPreferences): PetPreferences {
  const dismissed = new Set(current.dismissedTips);
  dismissed.add(tipId);
  const next = {
    ...current,
    dismissedTips: [...dismissed].slice(-100),
  };
  savePreferences(hostId, next);
  return next;
}

export function getDefaultPreferences(): PetPreferences {
  return {
    movement: "roam",
    tips: true,
    firstVisit: true,
    hidden: false,
    motionPaused: false,
    proactiveAi: false,
    dismissedTips: [],
  };
}
