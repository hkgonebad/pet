import type { PetContext, PetPreferences, PetTipState, TipRule } from "./types.js";

const DEFAULT_TIP_COOLDOWN_MS = 5 * 60 * 1000;
const DEFAULT_TIP_MAX_PER_SESSION = 3;

export function canShowTip(
  prefs: PetPreferences,
  lastTipTime: number,
  totalShown: number,
  now = Date.now(),
) {
  return (
    prefs.tips &&
    totalShown < DEFAULT_TIP_MAX_PER_SESSION &&
    now - lastTipTime >= DEFAULT_TIP_COOLDOWN_MS
  );
}

const DOCS_MAX_UNPROMPTED = 1;

export const defaultTips: TipRule[] = [];

export function selectTip(
  tips: TipRule[],
  ctx: PetContext,
  prefs: PetPreferences,
  tipStates: Map<string, PetTipState>,
  isDocs: boolean,
): TipRule | null {
  if (!prefs.tips || (isDocs && tipStates.size >= DOCS_MAX_UNPROMPTED)) return null;
  const eligible = tips
    .filter((tip) => {
      if (prefs.dismissedTips.includes(tip.id)) return false;
      const state = tipStates.get(tip.id);
      if (state?.dismissed) return false;
      if (
        state &&
        Date.now() - state.shownAt < Math.max(DEFAULT_TIP_COOLDOWN_MS, tip.cooldownMs ?? 0)
      )
        return false;
      if ((state ? (state.count ?? 1) : 0) >= (tip.maxPerSession ?? DEFAULT_TIP_MAX_PER_SESSION))
        return false;
      if (tip.topicId && !ctx.topicIds.includes(tip.topicId)) return false;
      if (tip.conditions && !tip.conditions(ctx)) return false;
      return true;
    })
    .sort((a, b) => (a.priority ?? 5) - (b.priority ?? 5));

  return eligible[0] ?? null;
}

export function canShowProactiveTip(
  prefs: PetPreferences,
  _tipStates: Map<string, PetTipState>,
  lastTipTime: number,
  totalShown: number,
): boolean {
  return canShowTip(prefs, lastTipTime, totalShown);
}
