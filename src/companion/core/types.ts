import type { PetCommand } from "@hkgonebad/pet/rig";
import type { BehaviorSettings } from "@hkgonebad/pet/settings";
import type { Skin } from "@hkgonebad/pet/skin";

export type PetVisibility = "waiting" | "visible" | "hidden" | "suspended";

export type PetBody =
  | "idle"
  | "walking"
  | "running"
  | "focused"
  | "happy"
  | "concerned"
  | "sleeping";

export type PetHelp = "closed" | "tip" | "panel" | "asking" | "answer" | "unavailable";

export type PetPhase = "loading" | "ready" | "running" | "blocked" | "empty" | "error";

export type MovementMode = "roam" | "dock";
export type PetActivityPhase =
  | "idle"
  | "held"
  | "throw"
  | "peek"
  | "tissue-reach"
  | "tissue-grip"
  | "tissue-extend"
  | "tissue-swing"
  | "tissue-pull"
  | "tissue-release"
  | "tissue-flutter"
  | "tissue-settle"
  | "tissue-retract"
  | "jetpack-prepare"
  | "jetpack-launch"
  | "jetpack-travel"
  | "jetpack-land"
  | "jetpack-settle"
  | "land";

export interface PetContext {
  version: 1;
  hostId: string;
  pageId: string;
  revision: number;
  phase: PetPhase;
  facts: Record<string, string | number | boolean>;
  topicIds: string[];
  actionIds: string[];
  ai: "off" | "ready" | "unavailable";
}

export type PetRect = import("@hkgonebad/pet/world").Rect;

/** Host-supplied landmarks for local drop reactions. Never read from page text. */
export type PetPlace = import("@hkgonebad/pet/world").Place;

export interface PetAnchor {
  id: string;
  point: { x: number; y: number };
}

export interface SafeZone {
  id: string;
  rect: PetRect;
}

export interface ExclusionZone {
  id: string;
  rect: PetRect;
  padding?: number;
}

export interface PetLayout {
  zones: SafeZone[];
  exclusions: ExclusionZone[];
}

export interface PetPreferences {
  movement: MovementMode;
  tips: boolean;
  firstVisit: boolean;
  hidden: boolean;
  motionPaused: boolean;
  proactiveAi: boolean;
  dismissedTips: string[];
  dockPosition?: { x: number; y: number };
}

export interface TipRule {
  id: string;
  topicId?: string;
  content: string;
  conditions?: (ctx: PetContext) => boolean;
  priority?: number;
  cooldownMs?: number;
  maxPerSession?: number;
}

export interface PetAction {
  id: string;
  label: string;
  handler: () => void | Promise<void>;
}

export interface PetAiAdapter {
  ask?(
    input: {
      question: string;
      pageId: string;
      contextRevision: number;
      topicIds: string[];
      selectedEvidenceId?: string;
    },
    signal: AbortSignal,
  ): Promise<{
    text: string;
    sourceIds: string[];
    actionIds: string[];
  }>;
  askStream?: (
    input: { question: string; pageId: string; contextRevision: number; topicIds: string[] },
    signal: AbortSignal,
    onEvent: (event: { type: "text" | "stop" | "error"; text?: string; message?: string }) => void,
  ) => Promise<{ sourceIds: string[]; actionIds: string[] }>;
  suggest?: (
    input: {
      pageId: string;
      contextRevision: number;
      phase: PetPhase;
      topicIds: string[];
      activityIds: string[];
    },
    signal: AbortSignal,
  ) => Promise<{ activityId?: string }>;
}

export interface PetConfig {
  mount: HTMLElement;
  hostId: string;
  skin: PetSkin | Skin;
  behavior?: BehaviorSettings;
  storagePrefix?: string;
  context: PetContext;
  tips?: TipRule[];
  actions?: PetAction[];
  ai?: PetAiAdapter;
  layout?: PetLayout;
  preferences?: Partial<PetPreferences>;
  appearanceDelayMs?: number;
  displayName?: string;
  labels?: Partial<Record<"help" | "ask" | "play" | "settings" | "hide" | "restore", string>>;
  topics?: Record<string, string>;
  animationHooks?: PetAnimationHooks;
}

export interface PetController
  extends Pick<
    import("@hkgonebad/pet/behavior").PetController,
    | "getState"
    | "getPersonality"
    | "getInteractionMemory"
    | "getAvailableActions"
    | "event"
    | "feel"
  > {
  getCapabilities(): ReturnType<typeof import("@hkgonebad/pet/command").getControls>;
  getEnvironment(): PetPlace[];
  observe(entries: import("@hkgonebad/pet/world").PlaceEntry[]): () => void;
  setSkin(skin: PetConfig["skin"], behavior?: PetConfig["behavior"]): void;
  command(command: PetCommand): boolean;
  setPlaces(places: PetPlace[]): void;
  setAnchors(anchors: PetAnchor[]): void;
  setContext(ctx: PetContext): void;
  setLayout(layout: PetLayout): void;
  setSuppressed(key: string, value: boolean): void;
  send(event: PetEvent): void;
  setPreferences(prefs: Partial<PetPreferences>): void;
  getPreferences(): Readonly<PetPreferences>;
  setActions(actions?: PetAction[]): void;
  setAi(ai?: PetAiAdapter): void;
  setDisplayName(displayName: string): void;
  showTrick(): void;
  showJetpack(): void;
  show(): void;
  hide(): void;
  destroy(): void;
}

export interface PetAnimationHooks {
  onPoseStart?: (pose: PetPose) => void;
  onPoseEnd?: (pose: PetPose) => void;
  onActivityFrame?: (frame: PetActivityFrame) => void;
}

export interface PetActivityFrame {
  phase: PetActivityPhase;
  progress: number;
  position: PetRect;
  facing: "left" | "right";
  anchor?: { id: string; x: number; y: number };
  cleanup: boolean;
}

export type PetPose =
  | "idle"
  | "blink"
  | "look-left"
  | "look-right"
  | "walk-1"
  | "walk-2"
  | "walk-3"
  | "walk-4"
  | "run-1"
  | "run-2"
  | "run-3"
  | "run-4"
  | "happy"
  | "thinking"
  | "concerned"
  | "sleep"
  | "pat";

export interface PetSkin {
  id: string;
  width: number;
  height: number;
  viewBox: string;
  idleBody: string;
  poses: Record<PetPose, string>;
  renderPose(pose: PetPose, instanceId: string): string;
  /** Optional face-only drawing. It must not contain scripts or nested SVGs. */
  renderExpression?(expression: PetExpression): string;
  createActivityArt?(mount: HTMLElement): { draw(frame: PetActivityFrame): void; clear(): void };
}

export type PetExpression =
  | "idle"
  | "blink"
  | "happy"
  | "thinking"
  | "concerned"
  | "sleep"
  | "curious"
  | "surprised"
  | "shy"
  | "wink"
  | "skeptical"
  | "sleepy";

export interface PetEvent {
  type:
    | "page.changed"
    | "task.started"
    | "task.completed"
    | "task.failed"
    | "help.requested"
    | "tip.dismissed"
    | "preferences.changed"
    | "tab.visible"
    | "tab.hidden"
    | "pointer.approach"
    | "pointer.leave"
    | "overlay.open"
    | "overlay.close"
    | "text.entry"
    | "text.exit"
    | "drag.start"
    | "drag.end"
    | "print.start"
    | "print.end"
    | "keyboard.show"
    | "keyboard.hide"
    | "pet.click"
    | "pet.pat"
    | "bubble.dismiss"
    | "action.click"
    | "ai.response"
    | "ai.error"
    | "ai.timeout"
    | "cooldown.expire"
    | "tick"
    | "destroy";
  eventId?: string;
  payload?: Record<string, unknown>;
}

export interface PetTipState {
  ruleId: string;
  shownAt: number;
  dismissed: boolean;
  count?: number;
}
