import { assign, setup } from "xstate";
import type {
  PetBody,
  PetHelp,
  PetLayout,
  PetContext as PetPageContext,
  PetPreferences,
  PetVisibility,
} from "./types.js";

export interface PetMachineContext {
  pageContext: PetPageContext;
  preferences: PetPreferences;
  layout: PetLayout;
  visibility: PetVisibility;
  body: PetBody;
  help: PetHelp;
  suppressed: Record<string, boolean>;
  lastTipTime: number;
  tipCount: number;
  sessionTipIds: string[];
  currentTipId: string | null;
  currentAnswer: string | null;
  requestAbort: AbortController | null;
  blinkTimer: number | null;
  sleepTimer: number | null;
  tickTimer: number | null;
}

export interface PetMachineInput {
  pageContext: PetPageContext;
  preferences: PetPreferences;
  layout: PetLayout;
}

export type PetMachineEvent =
  | { type: "APPEAR" }
  | { type: "HIDE" }
  | { type: "SHOW" }
  | { type: "SUSPEND" }
  | { type: "RESUME" }
  | { type: "SET_CONTEXT"; ctx: PetPageContext }
  | { type: "SET_LAYOUT"; layout: PetLayout }
  | { type: "SET_SUPPRESSED"; key: string; value: boolean }
  | { type: "SET_PREFS"; prefs: Partial<PetPreferences> }
  | { type: "PAGE_CHANGED" }
  | { type: "TASK_STARTED" }
  | { type: "TASK_COMPLETED"; eventId?: string }
  | { type: "TASK_FAILED"; eventId?: string }
  | { type: "PET_CLICKED" }
  | { type: "PET_PAT" }
  | { type: "BUBBLE_DISMISS" }
  | { type: "ACTION_CLICK"; actionId: string }
  | { type: "REQUEST_HELP" }
  | { type: "TIP_READY"; tipId: string; content: string }
  | { type: "AI_RESPONSE"; text: string }
  | { type: "AI_ERROR" }
  | { type: "AI_TIMEOUT" }
  | { type: "BLINK" }
  | { type: "ENTER_SLEEP" }
  | { type: "TICK" }
  | { type: "TAB_HIDDEN" }
  | { type: "TAB_VISIBLE" }
  | { type: "OVERLAY_OPEN" }
  | { type: "OVERLAY_CLOSE" }
  | { type: "TEXT_ENTRY_START" }
  | { type: "TEXT_ENTRY_END" }
  | { type: "POINTER_APPROACH" }
  | { type: "POINTER_LEAVE" }
  | { type: "PRINT_START" }
  | { type: "PRINT_END" }
  | { type: "KEYBOARD_SHOW" }
  | { type: "KEYBOARD_HIDE" }
  | { type: "DRAG_START" }
  | { type: "DRAG_END" }
  | { type: "DESTROY" };

const FIVE_MINUTES = 5 * 60 * 1000;

export const petMachine = setup({
  types: {
    context: {} as PetMachineContext,
    events: {} as PetMachineEvent,
    input: {} as PetMachineInput,
  },
  guards: {
    isHidden: ({ context }) => context.preferences.hidden || context.visibility === "hidden",
    isDocked: ({ context }) => context.preferences.movement === "dock",
    isVisible: ({ context }) => context.visibility === "visible",
    isSuspended: ({ context }) => context.visibility === "suspended",
    canShowTip: ({ context }) =>
      context.help === "closed" &&
      (context.pageContext.phase === "ready" || context.pageContext.phase === "empty") &&
      context.preferences.tips &&
      !context.preferences.hidden &&
      !context.preferences.motionPaused &&
      !Object.values(context.suppressed).some(Boolean) &&
      context.tipCount < 3 &&
      Date.now() - context.lastTipTime > FIVE_MINUTES,
    helpClosed: ({ context }) => context.help === "closed",
    helpOpen: ({ context }) => context.help !== "closed",
    hasPageContext: ({ context }) => context.pageContext.phase !== "loading",
    shouldSleep: ({ context }) => {
      const idleTime = Date.now() - context.lastTipTime;
      return idleTime > 60_000 && context.body === "idle" && context.help === "closed";
    },
  },
  actions: {
    markVisible: assign({ visibility: "visible" }),
    markHidden: assign({ visibility: "hidden" }),
    markSuspended: assign({ visibility: "suspended" }),
    setBody: assign({
      body: ({ event }) => {
        if (event.type === "TASK_COMPLETED") return "happy";
        if (event.type === "TASK_FAILED") return "concerned";
        if (event.type === "TASK_STARTED") return "focused";
        if (event.type === "ENTER_SLEEP") return "sleeping";
        if (event.type === "PET_PAT") return "happy";
        return "idle";
      },
    }),
    updateContext: assign({
      pageContext: ({ event, context }) => {
        if (event.type === "SET_CONTEXT") return event.ctx;
        return context.pageContext;
      },
    }),
    setBodyFromContext: assign({
      body: ({ event, context }) => {
        if (event.type !== "SET_CONTEXT") return context.body;
        if (event.ctx.phase === "running") return "focused";
        if (event.ctx.phase === "error" || event.ctx.phase === "blocked") return "concerned";
        if (context.body === "concerned" && context.pageContext.phase === "blocked") return "idle";
        return context.body === "focused" ? "idle" : context.body;
      },
    }),
    updateLayout: assign({
      layout: ({ event, context }) => {
        if (event.type === "SET_LAYOUT") return event.layout;
        return context.layout;
      },
    }),
    updatePrefs: assign({
      preferences: ({ context, event }) => {
        if (event.type !== "SET_PREFS") return context.preferences;
        return { ...context.preferences, ...event.prefs };
      },
    }),
    setSuppressed: assign({
      suppressed: ({ context, event }) => {
        if (event.type !== "SET_SUPPRESSED") return context.suppressed;
        return { ...context.suppressed, [event.key]: event.value };
      },
    }),
    showTip: assign({
      help: "tip",
      currentTipId: ({ event }) => {
        if (event.type === "TIP_READY") return event.tipId;
        return null;
      },
      lastTipTime: () => Date.now(),
      tipCount: ({ context }) => context.tipCount + 1,
      sessionTipIds: ({ context, event }) => {
        if (event.type === "TIP_READY") return [...context.sessionTipIds, event.tipId];
        return context.sessionTipIds;
      },
    }),
    openPanel: assign({
      help: "panel",
    }),
    startAsking: assign({
      help: "asking",
      requestAbort: () => new AbortController(),
    }),
    showAnswer: assign({
      help: "answer",
      currentAnswer: ({ event }) => {
        if (event.type === "AI_RESPONSE") return event.text;
        return null;
      },
      requestAbort: () => null,
    }),
    showError: assign({
      help: "panel",
      requestAbort: () => null,
    }),
    closeHelp: assign({
      help: "closed",
      currentTipId: null,
      currentAnswer: null,
      requestAbort: ({ context }) => {
        context.requestAbort?.abort();
        return null;
      },
    }),
    markFirstVisitDone: assign({
      preferences: ({ context }) => ({ ...context.preferences, firstVisit: false }),
    }),
    startBlink: assign({
      body: "idle",
    }),
    enterSleep: assign({
      body: "sleeping",
    }),
  },
}).createMachine({
  id: "pet",
  initial: "waiting",
  context: ({ input }) => ({
    pageContext: input.pageContext,
    preferences: input.preferences,
    layout: input.layout,
    visibility: "waiting",
    body: input.pageContext.phase === "blocked" ? "concerned" : "idle",
    help: "closed",
    suppressed: {},
    lastTipTime: 0,
    tipCount: 0,
    sessionTipIds: [],
    currentTipId: null,
    currentAnswer: null,
    requestAbort: null,
    blinkTimer: null,
    sleepTimer: null,
    tickTimer: null,
  }),
  states: {
    waiting: {
      on: {
        APPEAR: {
          target: "visible",
          guard: "hasPageContext",
        },
        SET_CONTEXT: {
          actions: ["setBodyFromContext", "updateContext"],
        },
        SET_LAYOUT: { actions: "updateLayout" },
        SET_PREFS: { actions: "updatePrefs" },
        SET_SUPPRESSED: { actions: "setSuppressed" },
        SHOW: "visible",
        HIDE: "hidden",
        SUSPEND: "suspended",
        DESTROY: "destroyed",
      },
    },
    visible: {
      entry: "markVisible",
      on: {
        DRAG_START: "held",
        HIDE: "hidden",
        SUSPEND: "suspended",
        TAB_HIDDEN: "suspended",
        PET_CLICKED: [
          {
            guard: "helpClosed",
            actions: "openPanel",
          },
        ],
        PET_PAT: {
          actions: "setBody",
        },
        BUBBLE_DISMISS: {
          actions: "closeHelp",
        },
        REQUEST_HELP: {
          guard: "helpClosed",
          actions: "openPanel",
        },
        TIP_READY: {
          guard: "canShowTip",
          actions: "showTip",
        },
        TASK_COMPLETED: {
          actions: "setBody",
        },
        TASK_FAILED: {
          actions: "setBody",
        },
        TASK_STARTED: { actions: "setBody" },
        PAGE_CHANGED: { actions: "setBody" },
        OVERLAY_OPEN: "suspended",
        TEXT_ENTRY_START: "suspended",
        PRINT_START: "suspended",
        SET_CONTEXT: {
          actions: ["setBodyFromContext", "updateContext"],
        },
        SET_LAYOUT: {
          actions: "updateLayout",
        },
        SET_PREFS: {
          actions: "updatePrefs",
        },
        SET_SUPPRESSED: {
          actions: "setSuppressed",
        },
        DESTROY: "destroyed",
      },
    },
    held: {
      entry: "markVisible",
      on: {
        DRAG_END: "visible",
        HIDE: "hidden",
        SUSPEND: "suspended",
        TAB_HIDDEN: "suspended",
        SET_CONTEXT: { actions: ["setBodyFromContext", "updateContext"] },
        SET_LAYOUT: { actions: "updateLayout" },
        SET_PREFS: { actions: "updatePrefs" },
        SET_SUPPRESSED: { actions: "setSuppressed" },
        DESTROY: "destroyed",
      },
    },
    hidden: {
      entry: "markHidden",
      on: {
        SHOW: "visible",
        SET_PREFS: { actions: "updatePrefs" },
        SET_CONTEXT: { actions: ["setBodyFromContext", "updateContext"] },
        SET_LAYOUT: { actions: "updateLayout" },
        SET_SUPPRESSED: { actions: "setSuppressed" },
        DESTROY: "destroyed",
      },
    },
    suspended: {
      entry: "markSuspended",
      on: {
        HIDE: "hidden",
        RESUME: "visible",
        TAB_VISIBLE: "visible",
        OVERLAY_CLOSE: "visible",
        TEXT_ENTRY_END: "visible",
        PRINT_END: "visible",
        DESTROY: "destroyed",
        SET_PREFS: { actions: "updatePrefs" },
        SET_CONTEXT: { actions: ["setBodyFromContext", "updateContext"] },
        SET_LAYOUT: { actions: "updateLayout" },
        SET_SUPPRESSED: { actions: "setSuppressed" },
        TASK_STARTED: { actions: "setBody" },
        TASK_COMPLETED: { actions: "setBody" },
        TASK_FAILED: { actions: "setBody" },
      },
    },
    destroyed: {
      type: "final",
    },
  },
});
