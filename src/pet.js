import { bindPet, createPetState } from "./behavior.js";
import { readConfig } from "./config.js";
import { bindPetMenu } from "./menu.js";

export { createPet } from "./mount.js";

export function mountPet(target, settings, { onOpen = () => {}, behavior } = {}) {
  const config = readConfig(settings);
  const pet = createPetState(["default"], behavior);
  const host = document.createElement("div");
  const root = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = `
    :host { position:fixed; bottom:max(16px,env(safe-area-inset-bottom)); z-index:40; font:14px system-ui; color:CanvasText; }
    .pet,.open { display:flex; flex-direction:column; align-items:center; gap:8px; }
    button { cursor:pointer; font:inherit; color:CanvasText; background:Canvas; border:1px solid ButtonBorder; border-radius:8px; min-height:44px; padding:8px 12px; }
    button:focus-visible { outline:3px solid Highlight; outline-offset:3px; }
    .open { background:transparent; border:0; padding:0; }
    .label { padding:8px 12px; background:Canvas; border:1px solid ButtonBorder; border-radius:8px; }
    .art { display:block; position:relative; width:96px; overflow:hidden; image-rendering:pixelated; }
    img { position:absolute; top:0; height:100%; max-width:none; pointer-events:none; }
    .tools { display:flex; gap:4px; flex-wrap:wrap; max-width:260px; justify-content:center; }
  `;
  const motion = document.createElement("link");
  motion.rel = "stylesheet";
  motion.href = new URL("./motion.css", import.meta.url).href;
  const container = document.createElement("div");
  container.className = "pet";
  const open = document.createElement("button");
  open.type = "button";
  open.className = "open";
  open.dataset.petHandle = "";
  open.setAttribute("aria-label", "Open chat with " + config.name);
  const label = document.createElement("span");
  label.className = "label";
  const art = document.createElement("span");
  art.className = "art";
  art.dataset.petArt = "";
  art.setAttribute("aria-hidden", "true");
  art.style.aspectRatio = config.avatar.frameWidth + " / " + config.avatar.frameHeight;
  const image = document.createElement("img");
  image.src = config.avatar.src;
  image.alt = "";
  image.draggable = false;
  image.style.width = config.avatar.columns * 100 + "%";
  art.append(image);
  open.append(label, art);
  const tools = document.createElement("div");
  tools.className = "tools";
  function button(text, action) {
    const control = document.createElement("button");
    control.type = "button";
    control.textContent = text;
    control.addEventListener("click", action);
    tools.append(control);
    return control;
  }
  const pause = button("Pause", () => pet.setPaused(!pet.getSnapshot().paused));
  const hide = button("Hide pet", () => pet.setHidden(!pet.getSnapshot().hidden));
  const move = button("Move left", () =>
    pet.dock(pet.getSnapshot().side === "right" ? "left" : "right"),
  );
  button("Wave", () => pet.act("wave"));
  button("Dance", () => pet.act("dance"));
  container.append(open, tools);
  root.append(style, motion, container);
  target.append(host);
  const unbind = bindPet(host, open, art, pet);
  const menu = button("Pet menu", () => {});
  const unbindMenu = bindPetMenu(open, pet, { trigger: menu });
  open.addEventListener("click", onOpen);
  function render() {
    const state = pet.getSnapshot();
    container.dataset.petPhase = state.phase;
    container.dataset.petAction = state.action || "";
    container.dataset.petDragging = String(state.dragging);
    container.dataset.petMotion = String(
      !state.paused && !state.reducedMotion && !state.suspended && !state.hidden && !state.dragging,
    );
    const frame = state.phase === "idle" && state.action === "wave" ? "greeting" : state.phase;
    image.style.left = -config.avatar.frames[frame] * 100 + "%";
    art.style.display = state.hidden ? "none" : "block";
    label.textContent = state.hidden ? "Chat" : config.name;
    pause.textContent = state.paused ? "Resume" : "Pause";
    pause.setAttribute("aria-pressed", String(state.paused));
    hide.textContent = state.hidden ? "Show pet" : "Hide pet";
    move.textContent = state.side === "right" ? "Move left" : "Move right";
    host.style.left = state.position
      ? state.position.x + "px"
      : state.side === "left"
        ? "max(16px, env(safe-area-inset-left))"
        : "auto";
    host.style.top = state.position ? state.position.y + "px" : "auto";
    host.style.bottom = state.position ? "auto" : "max(16px,env(safe-area-inset-bottom))";
    host.style.right =
      !state.position && state.side === "right" ? "max(16px, env(safe-area-inset-right))" : "auto";
  }
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const motionChange = () => pet.setReducedMotion(media.matches);
  const visibility = () => pet.suspend(document.hidden);
  media.addEventListener("change", motionChange);
  document.addEventListener("visibilitychange", visibility);
  const unsubscribe = pet.subscribe(render);
  pet.dock(config.side);
  pet.start();
  motionChange();
  visibility();
  render();
  return {
    ...pet,
    setPhase(next) {
      next === "greeting" ? pet.act("wave") : pet.setPhase(next);
    },
    hide() {
      pet.setHidden(true);
    },
    show() {
      pet.setHidden(false);
    },
    focus() {
      open.focus();
    },
    destroy() {
      unbind();
      unbindMenu();
      unsubscribe();
      pet.stop();
      media.removeEventListener("change", motionChange);
      document.removeEventListener("visibilitychange", visibility);
      open.removeEventListener("click", onOpen);
      host.remove();
    },
  };
}
