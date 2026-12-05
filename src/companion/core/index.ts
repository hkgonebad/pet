export { contextsEqual, validateContext } from "./context.js";
export {
  dismissTip,
  getDefaultPreferences,
  loadPreferences,
  savePreferences,
} from "./preferences.js";
export { type PetMachineContext, type PetMachineEvent, petMachine } from "./state.js";
export { canShowProactiveTip, defaultTips, selectTip } from "./tips.js";
export type {
  ExclusionZone,
  MovementMode,
  PetAction,
  PetActivityFrame,
  PetActivityPhase,
  PetAiAdapter,
  PetAnchor,
  PetBody,
  PetConfig,
  PetContext,
  PetController,
  PetEvent,
  PetExpression,
  PetHelp,
  PetLayout,
  PetPhase,
  PetPlace,
  PetPose,
  PetPreferences,
  PetRect,
  PetSkin,
  PetTipState,
  PetVisibility,
  SafeZone,
  TipRule,
} from "./types.js";
