import { arrow, autoUpdate, computePosition, flip, offset, shift } from "@floating-ui/dom";
import type { PetController as PetBehavior } from "@hkgonebad/pet/behavior";
import { mountRig, type PetCommand, type Rig } from "@hkgonebad/pet/rig";
import { readSkin, type Skin } from "@hkgonebad/pet/skin";
import type {
  ExclusionZone,
  PetActivityFrame,
  PetActivityPhase,
  PetExpression,
  PetPose,
  PetRect,
  PetSkin,
  SafeZone,
} from "../core/types.js";
import type { HeldMotionFrame } from "./heldMotion.js";
import type { PeekSide } from "./peek.js";

export interface BubbleContent {
  text: string;
  actions?: Array<{ id: string; label: string; detail?: string }>;
  choices?: boolean;
  type?: "tip" | "panel" | "answer" | "intro" | "unavailable";
  focus?: boolean;
  allowAsk?: boolean;
}

export interface RendererOptions {
  mount: HTMLElement;
  skin: PetSkin | Skin;
  behavior: PetBehavior;
  instanceId: string;
  onPetClick?: () => void;
  onPetPat?: () => void;
  onActionClick?: (actionId: string) => void;
  onBubbleDismiss?: () => void;
  onAsk?: (question: string) => void;
  displayName?: string;
}

const PET_Z_INDEX = "var(--pet-layer, 40)";
const PLACEMENT_PADDING = 8;
const PET_WIDTH = 80;

export class PetRenderer {
  private mount: HTMLElement;
  private skin: PetSkin | Skin;
  private behavior: PetBehavior;
  private rig: Rig | null = null;
  private instanceId: string;
  private container: HTMLDivElement;
  private svgEl: SVGElement | null = null;
  private bubbleEl: HTMLDivElement | null = null;
  private cleanupAutoUpdate: (() => void) | null = null;
  private savedExpression: string | null = null;
  private currentPose: PetPose = "idle";
  private baseEyes = "";
  private walkingFrame: number | null = null;
  private walkVersion = 0;
  private ignorePointerClickUntil = 0;
  private blinkTimeout: ReturnType<typeof setTimeout> | null = null;
  private blinkEndTimeout: ReturnType<typeof setTimeout> | null = null;
  private callbacks: Pick<
    RendererOptions,
    "onPetClick" | "onPetPat" | "onActionClick" | "onBubbleDismiss"
  >;
  private onAsk?: (question: string) => void;
  private focusedBeforeBubble: Element | null = null;
  private displayName: string;
  private placeNote: HTMLDivElement | null = null;
  private activityArt: ReturnType<NonNullable<PetSkin["createActivityArt"]>> | null = null;

  constructor(options: RendererOptions) {
    this.mount = options.mount;
    this.skin = "renderPose" in options.skin ? options.skin : readSkin(options.skin);
    this.behavior = options.behavior;
    this.instanceId = options.instanceId;
    this.callbacks = {
      onPetClick: options.onPetClick,
      onPetPat: options.onPetPat,
      onActionClick: options.onActionClick,
      onBubbleDismiss: options.onBubbleDismiss,
    };
    this.onAsk = options.onAsk;
    this.displayName = options.displayName?.trim().slice(0, 80) || "Companion";

    this.container = document.createElement("div");
    this.container.setAttribute("data-pet-container", this.instanceId);
    this.container.style.cssText = `
      position: fixed;
      pointer-events: none;
       z-index: ${PET_Z_INDEX};
    `;
    this.mount.appendChild(this.container);
  }

  getPetRect(): PetRect {
    if (!this.svgEl) return { x: 0, y: 0, width: 0, height: 0 };
    const rect = this.svgEl.getBoundingClientRect();
    // Hidden elements measure as zero. Keep the full body inside its safe
    // zone when placing it before the first show or after a route change.
    return {
      x: rect.width ? rect.x : Number.parseFloat(this.container.style.left) || 0,
      y: rect.height ? rect.y : Number.parseFloat(this.container.style.top) || 0,
      width: rect.width || PET_WIDTH,
      height: rect.height || Math.round(PET_WIDTH * (this.skin.height / this.skin.width)),
    };
  }

  get petAnchor(): HTMLElement {
    if (!this.svgEl) this.renderPose(this.currentPose);
    return this.svgEl as unknown as HTMLElement;
  }

  renderPose(pose: PetPose): void {
    if (this.container.dataset.blocked === "true") pose = "concerned";
    this.currentPose = pose;

    if (!this.svgEl) {
      this.svgEl = this.createSvgContainer();
      this.container.appendChild(this.svgEl);
    }

    if (!("renderPose" in this.skin)) {
      if (!this.rig) {
        const staging = this.mount.ownerDocument.createElement("div");
        this.rig = mountRig(staging, this.skin, {
          pet: this.behavior,
          interactive: true,
          onPoint: ({ zone }) => (zone ? this.behavior.hover(zone) : this.behavior.leave()),
        });
        this.svgEl.replaceChildren(this.rig.element);
        if (this.container.dataset.blocked === "true" && this.skin.expressions.concerned)
          this.rig.command({ expression: "concerned" });
      }
      this.svgEl.dataset.pose = pose;
      return;
    }
    this.svgEl.innerHTML = this.skin.renderPose(pose, this.instanceId);
    this.svgEl.dataset.pose = pose;
    this.baseEyes = this.svgEl.querySelector("[data-pet-eyes]")?.innerHTML ?? "";
    delete this.container.dataset.expression;
    this.applyPhaseExpression();
    const title = this.svgEl.querySelector("title");
    if (title) title.textContent = this.displayName;
  }

  setSkin(value: PetSkin | Skin): void {
    const skin = "renderPose" in value ? value : readSkin(value);
    this.stopBlinkLoop();
    this.stopWalkAnimation();
    this.activityArt?.clear();
    this.activityArt = null;
    this.rig?.destroy();
    this.rig = null;
    this.savedExpression = null;
    this.skin = skin;
    if (this.svgEl) {
      this.svgEl.setAttribute("viewBox", this.viewBox());
      this.svgEl.style.height = `${Math.round(PET_WIDTH * (skin.height / skin.width))}px`;
    }
    this.renderPose(this.currentPose);
  }

  command(command: PetCommand): boolean {
    if (!this.rig || this.container.dataset.blocked === "true") return false;
    const played = this.rig.command(command);
    if (command.reset) this.savedExpression = null;
    if (command.expression !== undefined) this.savedExpression = command.expression;
    return played;
  }

  private viewBox(): string {
    return "viewBox" in this.skin
      ? this.skin.viewBox
      : `0 0 ${this.skin.width} ${this.skin.height}`;
  }

  setExpression(expression: PetExpression | null): void {
    const eyes = this.svgEl?.querySelector("[data-pet-eyes]");
    if (!eyes || !("renderPose" in this.skin) || !this.skin.renderExpression) return;
    if (expression === null) {
      if (!this.container.dataset.expression) return;
      eyes.innerHTML = this.baseEyes;
      delete this.container.dataset.expression;
    } else if (this.container.dataset.expression !== expression) {
      eyes.innerHTML = this.skin.renderExpression(expression);
      this.container.dataset.expression = expression;
    }
  }

  private applyPhaseExpression(): void {
    const phase = this.container.dataset.activityPhase;
    if (this.container.dataset.dragging === "true" || phase === "held" || phase === "throw")
      this.setExpression("surprised");
    else if (phase === "peek")
      this.setExpression(this.currentPose === "happy" ? "happy" : "curious");
    else if (
      phase === "tissue-reach" ||
      phase === "tissue-grip" ||
      phase === "tissue-extend" ||
      phase === "tissue-pull"
    )
      this.setExpression("thinking");
    else if (phase === "tissue-swing" || phase === "tissue-release" || phase === "tissue-flutter")
      this.setExpression("surprised");
    else if (
      phase === "tissue-settle" ||
      phase === "tissue-retract" ||
      phase === "land" ||
      phase === "jetpack-land" ||
      phase === "jetpack-settle"
    )
      this.setExpression("happy");
  }

  private createSvgContainer(): SVGElement {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", this.viewBox());
    svg.setAttribute("role", "button");
    svg.setAttribute("tabindex", "0");
    svg.setAttribute("aria-label", `Open ${this.displayName} help`);
    svg.setAttribute("aria-haspopup", "dialog");
    svg.setAttribute("aria-expanded", "false");
    svg.setAttribute("aria-description", "Drag to move. Press Enter or click for help.");
    svg.style.cssText = `
      width: ${PET_WIDTH}px;
      height: ${Math.round(PET_WIDTH * (this.skin.height / this.skin.width))}px;
      pointer-events: auto;
      cursor: grab;
      touch-action: none;
      user-select: none;
    `;
    svg.addEventListener("click", (event) => {
      if (event.detail > 0 && performance.now() < this.ignorePointerClickUntil) {
        this.ignorePointerClickUntil = 0;
        event.preventDefault();
        return;
      }
      this.callbacks.onPetClick?.();
    });
    svg.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      this.callbacks.onPetClick?.();
    });
    svg.addEventListener("keydown", (event) => {
      if (
        event.key === "Enter" ||
        event.key === " " ||
        event.key === "ContextMenu" ||
        (event.shiftKey && event.key === "F10")
      ) {
        event.preventDefault();
        this.callbacks.onPetClick?.();
      }
    });
    svg.addEventListener("dblclick", () => this.callbacks.onPetPat?.());
    return svg;
  }

  setMotionPaused(paused: boolean): void {
    this.container.dataset.motionPaused = String(paused);
    if (paused) this.activityArt?.clear();
  }

  setDragging(dragging: boolean): void {
    this.container.dataset.dragging = String(dragging);
    if (dragging) this.setExpression("surprised");
    else this.setExpression(null);
    if (this.svgEl) this.svgEl.style.cursor = dragging ? "grabbing" : "grab";
  }

  setHeldOrigin(x: number, y: number): void {
    this.container.style.setProperty(
      "--pet-hold-x",
      `${Math.max(0, Math.min(1, x)) * this.skin.width}px`,
    );
    this.container.style.setProperty(
      "--pet-hold-y",
      `${Math.max(0, Math.min(1, y)) * this.skin.height}px`,
    );
  }

  setHeldMotion(frame: HeldMotionFrame | null): void {
    if (!frame) {
      delete this.container.dataset.heldPhysics;
      return;
    }
    this.container.dataset.heldPhysics = "true";
    this.container.style.setProperty("--pet-hold-turn", `${frame.turn}deg`);
    this.container.style.setProperty("--pet-hold-arm", `${frame.arm}deg`);
    this.container.style.setProperty("--pet-hold-knee", `${frame.knee}deg`);
    this.container.style.setProperty("--pet-hold-stretch", String(1 + frame.stretch));
  }

  setFlightRotation(angle: number | null): void {
    const character = this.svgEl?.querySelector<SVGElement>("[data-pet-character]");
    if (!character) return;
    if (angle === null) {
      character.style.removeProperty("transform");
      character.style.removeProperty("transform-origin");
      return;
    }
    character.style.transformOrigin = "154px 177.5px";
    character.style.transform = `rotate(${angle}deg)`;
  }

  setActivityPhase(phase: PetActivityPhase): void {
    if (phase === "idle") this.activityArt?.clear();
    if (this.container.dataset.activityPhase === phase) return;
    this.container.dataset.activityPhase = phase;
    this.setExpression(null);
    this.applyPhaseExpression();
    if (phase === "idle") delete this.container.dataset.peekSide;
  }

  drawActivityFrame(frame: PetActivityFrame): void {
    if (frame.cleanup || this.container.dataset.motionPaused === "true") {
      this.activityArt?.clear();
      return;
    }
    // This accessory belongs to the tissue-box skin, not every package consumer.
    if (!("renderPose" in this.skin) || !this.skin.createActivityArt) return;
    this.activityArt ??= this.skin.createActivityArt(this.container);
    this.activityArt.draw(frame);
  }

  setPeekSide(side: PeekSide): void {
    this.container.dataset.peekSide = side;
  }

  setLocalActivity(id: string | null): void {
    if (id) this.container.dataset.localActivity = id;
    else {
      delete this.container.dataset.localActivity;
      this.setExpression(null);
    }
  }

  setPlaceNote(text: string | null): void {
    this.placeNote?.remove();
    this.placeNote = null;
    if (!text) return;
    const note = document.createElement("div");
    note.className = "pet-place-note";
    note.setAttribute("role", "status");
    note.textContent = text;
    this.container.appendChild(note);
    this.placeNote = note;
  }

  setLook(x: number, y: number, wave: boolean): void {
    this.container.dataset.looking = "true";
    this.container.dataset.wave = wave ? (x < 0 ? "left" : "right") : "none";
    this.container.style.setProperty("--pet-look-x", `${x * 18}px`);
    this.container.style.setProperty("--pet-look-y", `${y * 10}px`);
    this.container.style.setProperty("--pet-look-turn", `${x * 11}deg`);
    this.container.style.setProperty("--pet-look-lean", `${x * 6}px`);
    this.container.style.setProperty("--pet-look-lift", `${y * 8}px`);
  }

  clearLook(): void {
    this.container.dataset.looking = "false";
    this.container.dataset.wave = "none";
    for (const name of ["x", "y", "turn", "lean", "lift"])
      this.container.style.removeProperty(`--pet-look-${name}`);
  }

  isResting(): boolean {
    return this.currentPose === "idle" || this.currentPose === "blink";
  }

  isPassiveBubble(): boolean {
    return this.bubbleEl?.dataset.type === "intro" || this.bubbleEl?.dataset.type === "tip";
  }

  dismissForDrag(): void {
    if (!this.isPassiveBubble()) return;
    this.hideBubble(false);
    this.callbacks.onBubbleDismiss?.();
  }

  skipDropClick(): void {
    this.ignorePointerClickUntil = performance.now() + 300;
  }

  setPosition(x: number, y: number): void {
    this.container.style.transform = "";
    this.container.style.left = `${x}px`;
    this.container.style.top = `${y}px`;
  }

  setDisplayName(displayName: string): void {
    this.displayName = displayName.trim().slice(0, 80) || "Companion";
    this.svgEl?.setAttribute("aria-label", `Open ${this.displayName} help`);
    const title = this.svgEl?.querySelector("title");
    if (title) title.textContent = this.displayName;
  }

  setBlocked(blocked: boolean): void {
    if (this.container.dataset.blocked === String(blocked)) return;
    this.container.dataset.blocked = String(blocked);
    if (!("renderPose" in this.skin) && this.skin.expressions.concerned)
      this.rig?.command({ expression: blocked ? "concerned" : this.savedExpression });
    if (blocked || this.currentPose === "concerned")
      this.renderPose(blocked ? "concerned" : "idle");
  }

  setAnimatedPosition(x: number, y: number, originX: number, originY: number): void {
    this.container.style.transform = `translate3d(${x - originX}px, ${y - originY}px, 0)`;
  }

  async positionNearEdge(zones: SafeZone[], exclusions: ExclusionZone[]): Promise<boolean> {
    const petRect = this.getPetRect();
    const candidates = zones.length
      ? zones
      : [
          {
            id: "viewport",
            rect: { x: 8, y: 8, width: window.innerWidth - 16, height: window.innerHeight - 16 },
          },
        ];
    for (const zone of candidates) {
      const x = zone.rect.x + zone.rect.width - petRect.width - PLACEMENT_PADDING;
      const y = zone.rect.y + zone.rect.height - petRect.height - PLACEMENT_PADDING;
      const left = zone.rect.x + PLACEMENT_PADDING,
        top = zone.rect.y + PLACEMENT_PADDING;
      for (const [cx, cy] of [
        [x, y],
        [left, y],
        [x, top],
        [left, top],
      ]) {
        const candidate = {
          x: Math.max(left, cx),
          y: Math.max(top, cy),
          width: petRect.width,
          height: petRect.height,
        };
        if (
          candidate.x + candidate.width <= zone.rect.x + zone.rect.width &&
          candidate.y + candidate.height <= zone.rect.y + zone.rect.height &&
          !exclusions.some((e) => rectsOverlap(candidate, e.rect, e.padding ?? PLACEMENT_PADDING))
        ) {
          this.setPosition(candidate.x, candidate.y);
          return true;
        }
      }
    }
    this.hide();
    return false;
  }

  startWalkAnimation(onStep: (step: number, elapsedMs: number) => void): void {
    this.startMotion(["walk-1", "walk-2", "walk-3", "walk-4"], 160, onStep);
  }

  startRunAnimation(onStep: (step: number, elapsedMs: number) => void): void {
    this.startMotion(["run-1", "run-2", "run-3", "run-4"], 100, onStep);
  }

  private startMotion(
    poses: PetPose[],
    poseMs: number,
    onStep: (step: number, elapsedMs: number) => void,
  ): void {
    this.stopWalkAnimation();
    this.stopBlinkLoop();
    // Jointed skins animate one drawing. Other skins keep their frame poses.
    const jointed = Boolean(this.svgEl?.querySelector("[data-pet-knee]"));
    if (jointed) {
      this.renderPose("idle");
      this.container.dataset.gait = poses[0]?.startsWith("run") ? "run" : "walk";
    }
    const version = this.walkVersion;
    const startedAt = performance.now();
    const frame = (now: number) => {
      if (version !== this.walkVersion) return;
      this.walkingFrame = null;
      const elapsed = now - startedAt;
      const step = Math.floor(elapsed / poseMs);
      const pose = poses[step % poses.length];
      if (!jointed && pose && this.currentPose !== pose) this.renderPose(pose);
      onStep(step, elapsed);
      // The callback may stop, replace, or destroy this movement.
      if (version === this.walkVersion) this.walkingFrame = requestAnimationFrame(frame);
    };
    this.walkingFrame = requestAnimationFrame(frame);
  }

  stopWalkAnimation(): void {
    delete this.container.dataset.gait;
    this.walkVersion += 1;
    if (this.walkingFrame !== null) {
      cancelAnimationFrame(this.walkingFrame);
      this.walkingFrame = null;
    }
  }

  startBlinkLoop(): void {
    if (this.blinkTimeout !== null || this.blinkEndTimeout !== null) return;
    this.scheduleNextBlink();
  }

  private scheduleNextBlink(): void {
    const delay = 2000 + Math.random() * 4000;
    this.blinkTimeout = setTimeout(() => {
      this.blinkTimeout = null;
      if (this.currentPose === "idle") {
        if ("renderPose" in this.skin && this.skin.renderExpression) this.setExpression("blink");
        else this.renderPose("blink");
        this.blinkEndTimeout = setTimeout(() => {
          this.blinkEndTimeout = null;
          if (this.currentPose === "blink" || this.currentPose === "idle") {
            if ("renderPose" in this.skin && this.skin.renderExpression) this.setExpression(null);
            else this.renderPose("idle");
          }
          this.scheduleNextBlink();
        }, 150);
      } else {
        this.scheduleNextBlink();
      }
    }, delay);
  }

  stopBlinkLoop(): void {
    if (this.blinkTimeout !== null) {
      clearTimeout(this.blinkTimeout);
      this.blinkTimeout = null;
    }
    if (this.blinkEndTimeout !== null) {
      clearTimeout(this.blinkEndTimeout);
      this.blinkEndTimeout = null;
      if (this.container.dataset.expression === "blink") this.setExpression(null);
    }
  }

  showBubble(content: BubbleContent, anchor: HTMLElement): void {
    const oldFocus = this.focusedBeforeBubble;
    const focusWasInside = this.bubbleEl?.contains(document.activeElement);
    this.hideBubble(false);
    this.focusedBeforeBubble = focusWasInside ? oldFocus : document.activeElement;

    const bubble = document.createElement("div");
    this.bubbleEl = bubble;
    bubble.className = "pet-bubble";
    bubble.dataset.type = content.type ?? "panel";
    bubble.id = `${this.instanceId}-bubble`;
    bubble.setAttribute("role", "dialog");
    bubble.setAttribute("aria-labelledby", `${this.instanceId}-heading`);
    this.svgEl?.setAttribute("aria-expanded", "true");
    this.svgEl?.setAttribute("aria-controls", bubble.id);

    const heading = document.createElement("div");
    heading.className = "pet-bubble-heading";
    heading.id = `${this.instanceId}-heading`;
    heading.textContent = this.displayName;
    bubble.appendChild(heading);

    const body = document.createElement("div");
    body.className = "pet-bubble-body";
    body.tabIndex = 0;
    body.setAttribute("role", "region");
    body.setAttribute("aria-label", `${this.displayName}'s message`);
    const textEl = document.createElement("p");
    textEl.textContent = content.text;
    body.appendChild(textEl);
    bubble.appendChild(body);

    const footer = document.createElement("div");
    footer.className = "pet-bubble-footer";
    if (content.type === "panel" && content.allowAsk && this.onAsk) {
      const form = document.createElement("form");
      form.className = "pet-ask";
      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = 500;
      input.placeholder = "Ask about this page";
      input.setAttribute("aria-label", `Question for ${this.displayName}`);
      const send = document.createElement("button");
      send.type = "submit";
      send.className = "pet-button pet-button-primary";
      send.textContent = "Send";
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        if (this.bubbleEl === bubble && input.value.trim()) this.onAsk?.(input.value.trim());
      });
      form.append(input, send);
      footer.appendChild(form);
    }

    if (content.actions?.length) {
      const actionsEl = document.createElement("div");
      actionsEl.className = content.choices ? "pet-actions pet-play-choices" : "pet-actions";
      for (const [index, action] of content.actions.entries()) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = action.label;
        btn.dataset.actionId = action.id;
        btn.className =
          index === 0 && !content.choices ? "pet-button pet-button-primary" : "pet-button";
        if (action.detail) {
          const detail = document.createElement("span");
          detail.className = "pet-action-detail";
          detail.textContent = action.detail;
          btn.appendChild(detail);
        }
        btn.addEventListener("click", () => {
          if (this.bubbleEl === bubble) this.callbacks.onActionClick?.(action.id);
        });
        actionsEl.appendChild(btn);
      }
      // A long Play menu scrolls with the body, keeping Dismiss reachable.
      (content.choices ? body : footer).appendChild(actionsEl);
    }

    const dismiss = () => {
      if (this.bubbleEl !== bubble) return;
      this.hideBubble();
      this.callbacks.onBubbleDismiss?.();
    };
    const dismissBtn = document.createElement("button");
    dismissBtn.type = "button";
    dismissBtn.className = "pet-dismiss";
    dismissBtn.textContent = "Dismiss";
    dismissBtn.addEventListener("click", dismiss);
    footer.appendChild(dismissBtn);
    bubble.appendChild(footer);

    const arrowEl = document.createElement("div");
    arrowEl.className = "pet-bubble-arrow";
    arrowEl.setAttribute("aria-hidden", "true");
    bubble.appendChild(arrowEl);
    this.container.appendChild(bubble);
    let focusAfterPlacement = Boolean(content.focus);

    this.cleanupAutoUpdate = autoUpdate(
      anchor,
      bubble,
      () => {
        void computePosition(anchor, bubble, {
          placement: "top",
          middleware: [
            offset(14),
            flip({ padding: 12 }),
            shift({ padding: 12 }),
            arrow({ element: arrowEl, padding: 14 }),
          ],
        }).then(({ x, y, placement, middlewareData }) => {
          if (this.bubbleEl !== bubble) return;
          bubble.style.left = `${x}px`;
          bubble.style.top = `${y}px`;
          const side = placement.split("-")[0] ?? "top";
          bubble.dataset.side = side;
          const opposite =
            { top: "bottom", bottom: "top", left: "right", right: "left" }[side] ?? "bottom";
          const point = middlewareData.arrow;
          Object.assign(arrowEl.style, {
            left: point?.x == null ? "" : `${point.x}px`,
            top: point?.y == null ? "" : `${point.y}px`,
            right: "",
            bottom: "",
          });
          arrowEl.style.setProperty(opposite, "calc(var(--pet-arrow-size, 10px) / -2)");
          arrowEl.hidden = !point || Math.abs(point.centerOffset) > 1;
          bubble.dataset.placed = "true";
          if (focusAfterPlacement) {
            focusAfterPlacement = false;
            (bubble.querySelector("input, button") as HTMLElement | null)?.focus({
              preventScroll: true,
            });
          }
        });
      },
      { animationFrame: true },
    );

    bubble.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        dismiss();
      }
    });
  }

  hideBubble(restoreFocus = true): void {
    this.cleanupAutoUpdate?.();
    this.cleanupAutoUpdate = null;
    const focusWasInside = this.bubbleEl?.contains(document.activeElement);
    this.bubbleEl?.remove();
    this.bubbleEl = null;
    this.svgEl?.setAttribute("aria-expanded", "false");
    this.svgEl?.removeAttribute("aria-controls");
    if (restoreFocus && focusWasInside && this.focusedBeforeBubble?.isConnected) {
      const target = this.focusedBeforeBubble;
      if (target instanceof HTMLElement || target instanceof SVGElement) {
        target.focus({ preventScroll: true });
      }
    }
    this.focusedBeforeBubble = null;
  }

  updateBubble(text: string): void {
    const body = this.bubbleEl?.querySelector<HTMLElement>(".pet-bubble-body");
    const paragraph = body?.querySelector("p");
    if (!body || !paragraph) return;
    const following = body.scrollHeight - body.scrollTop - body.clientHeight < 24;
    paragraph.textContent = text;
    if (following) body.scrollTop = body.scrollHeight;
  }

  isBubbleOpen(): boolean {
    return this.bubbleEl !== null;
  }

  show(): void {
    this.container.style.display = "";
  }

  hide(): void {
    this.activityArt?.clear();
    this.container.style.display = "none";
    this.hideBubble();
  }

  destroy(): void {
    this.rig?.destroy();
    this.stopWalkAnimation();
    this.stopBlinkLoop();
    this.hideBubble();
    this.container.remove();
  }
}

export function isInRect(point: { x: number; y: number }, rect: PetRect, padding = 0): boolean {
  return (
    point.x >= rect.x - padding &&
    point.x <= rect.x + rect.width + padding &&
    point.y >= rect.y - padding &&
    point.y <= rect.y + rect.height + padding
  );
}

export function rectsOverlap(a: PetRect, b: PetRect, padding = 0): boolean {
  return !(
    a.x + a.width + padding < b.x ||
    b.x + b.width + padding < a.x ||
    a.y + a.height + padding < b.y ||
    b.y + b.height + padding < a.y
  );
}
