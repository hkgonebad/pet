import type { PetContext, PetPreferences, PetTipState, TipRule } from "./types.js";

const DEFAULT_COOLDOWN_MS = 5 * 60 * 1000;
const DEFAULT_MAX_PER_SESSION = 3;
const DOCS_MAX_UNPROMPTED = 1;

export const defaultTips: TipRule[] = [];

export function selectTip(
  tips: TipRule[],
  ctx: PetContext,
  prefs: PetPreferences,
  tipStates: Map<string, PetTipState>,
  isDocs: boolean,
): TipRule | null {
  const eligible = tips
    .filter((tip) => {
      if (prefs.dismissedTips.includes(tip.id)) return false;
      const state = tipStates.get(tip.id);
      if (state?.dismissed) return false;
      if (tip.topicId && !ctx.topicIds.includes(tip.topicId)) return false;
      if (tip.conditions && !tip.conditions(ctx)) return false;
      return true;
    })
    .sort((a, b) => (a.priority ?? 5) - (b.priority ?? 5));

  if (eligible.length === 0) return null;

  if (isDocs) {
    const sessionCount = eligible.filter((t) => {
      const state = tipStates.get(t.id);
      return state && !state.dismissed;
    }).length;
    if (sessionCount >= DOCS_MAX_UNPROMPTED) return null;
  }

  return eligible[0] ?? null;
}

export function canShowProactiveTip(
  prefs: PetPreferences,
  _tipStates: Map<string, PetTipState>,
  lastTipTime: number,
  totalShown: number,
): boolean {
  if (!prefs.tips) return false;
  if (totalShown >= DEFAULT_MAX_PER_SESSION) return false;
  const now = Date.now();
  if (now - lastTipTime < DEFAULT_COOLDOWN_MS) return false;
  return true;
}
