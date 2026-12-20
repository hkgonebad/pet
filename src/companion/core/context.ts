import type { PetContext, PetPhase } from "./types.js";

const VALID_PHASES: PetPhase[] = ["loading", "ready", "running", "blocked", "empty", "error"];
const MAX_FACT_KEY_LENGTH = 64;
const MAX_FACT_VALUE_STRING_LENGTH = 256;
const MAX_FACTS = 50;
const MAX_TOPIC_IDS = 20;
const MAX_ACTION_IDS = 20;

function isAllowedFactValue(value: unknown): value is string | number | boolean {
  if (typeof value === "boolean") return true;
  if (typeof value === "number" && Number.isFinite(value)) return true;
  if (typeof value === "string" && value.length <= MAX_FACT_VALUE_STRING_LENGTH) return true;
  return false;
}

export function validateContext(input: unknown): PetContext | null {
  if (!input || typeof input !== "object") return null;
  const obj = input as Record<string, unknown>;

  if (obj.version !== 1) return null;
  if (typeof obj.hostId !== "string" || !obj.hostId) return null;
  if (typeof obj.pageId !== "string" || !obj.pageId) return null;
  if (typeof obj.revision !== "number" || !Number.isFinite(obj.revision)) return null;
  if (!VALID_PHASES.includes(obj.phase as PetPhase)) return null;

  if (typeof obj.facts !== "object" || obj.facts === null || Array.isArray(obj.facts)) return null;
  const facts = obj.facts as Record<string, unknown>;
  const factKeys = Object.keys(facts);
  if (factKeys.length > MAX_FACTS) return null;
  for (const key of factKeys) {
    if (key.length > MAX_FACT_KEY_LENGTH) return null;
    if (!isAllowedFactValue(facts[key])) return null;
  }

  if (!Array.isArray(obj.topicIds) || obj.topicIds.length > MAX_TOPIC_IDS) return null;
  if (!obj.topicIds.every((id: unknown) => typeof id === "string")) return null;

  if (!Array.isArray(obj.actionIds) || obj.actionIds.length > MAX_ACTION_IDS) return null;
  if (!obj.actionIds.every((id: unknown) => typeof id === "string")) return null;

  if (obj.ai !== "off" && obj.ai !== "ready" && obj.ai !== "unavailable") return null;

  return {
    version: 1,
    hostId: obj.hostId,
    pageId: obj.pageId,
    revision: obj.revision,
    phase: obj.phase as PetPhase,
    facts: { ...facts } as PetContext["facts"],
    topicIds: [...obj.topicIds] as string[],
    actionIds: [...obj.actionIds] as string[],
    ai: obj.ai as PetContext["ai"],
  };
}

export function contextsEqual(a: PetContext, b: PetContext): boolean {
  if (
    a.hostId !== b.hostId ||
    a.pageId !== b.pageId ||
    a.revision !== b.revision ||
    a.phase !== b.phase ||
    a.ai !== b.ai
  )
    return false;
  const aFacts = Object.keys(a.facts),
    bFacts = Object.keys(b.facts);
  if (aFacts.length !== bFacts.length || aFacts.some((key) => a.facts[key] !== b.facts[key]))
    return false;
  return (["topicIds", "actionIds"] as const).every(
    (key) => a[key].length === b[key].length && a[key].every((id, i) => id === b[key][i]),
  );
}
