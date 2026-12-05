import { bindPet, createPetState } from "./behavior.js";
import { bindPetMenu } from "./menu.js";
import { makeSkin } from "./presets.js";
import { mountRig } from "./rig.js";
import { readBehavior } from "./settings.js";
import { readSkin } from "./skin.js";
import { createPetWorld } from "./world.js";

export function createPet(target, { skin, behavior, side = "right", onOpen } = {}) {
  let current = skin === undefined ? makeSkin() : readSkin(skin);
  const appearances = (value) => [
    "default",
    ...Object.keys(value.outfits).filter((x) => x !== "default"),
  ];
  const rules = (value, settings) => readBehavior(settings ?? value.behavior);
  const pet = createPetState(appearances(current), rules(current, behavior));
  pet.setClips(current.actions);
  pet.dock(side);
  const doc = target.ownerDocument;
  const view = doc.defaultView;
  const host = doc.createElement("div");
  host.dataset.pet = "";
  const root = host.attachShadow({ mode: "open" });
  const handle = doc.createElement("button");
  handle.type = "button";
  handle.className = "pet-art";
  const art = doc.createElement("span");
  handle.append(art);
  const menu = doc.createElement("button");
  menu.type = "button";
  menu.className = "pet-menu-trigger";
  menu.textContent = "Pet menu";
  const style = doc.createElement("style");
  style.textContent = `
    :host { position:fixed; z-index:var(--pet-layer,40); display:grid; justify-items:center;
      gap:4px; font:14px system-ui; }
    [hidden] { display:none; }
    button { font:inherit; color:CanvasText; cursor:pointer; }
    button:focus-visible { outline:3px solid Highlight; outline-offset:3px; }
    .pet-art { border:0; padding:0; background:none; touch-action:none; cursor:grab; }
    .pet-art span { display:block; width:var(--pet-size,96px); }
    .pet-menu-trigger { min-height:44px; border:1px solid ButtonBorder; border-radius:8px;
      padding:4px 10px; background:Canvas; }
  `;
  function drawSkin(value) {
    handle.setAttribute(
      "aria-label",
      onOpen ? `Open ${value.name}` : `Interact with ${value.name}`,
    );
    art.style.aspectRatio = `${value.width} / ${value.height}`;
    return mountRig(art, value, { pet, interactive: true });
  }
  let rig = drawSkin(current);
  root.append(style, handle, menu);
  target.append(host);
  const world = createPetWorld(pet, {
    getBody: () => host.getBoundingClientRect(),
    getViewport: () => ({ width: doc.documentElement.clientWidth, height: view.innerHeight }),
    rules: current.world,
  });
  const unbind = bindPet(host, handle, art, pet, { world });
  const moves = () =>
    Object.keys(current.actions).filter((name) => !["idle", "thinking", "talking"].includes(name));
  const unbindMenu = bindPetMenu(handle, pet, {
    trigger: menu,
    actions: moves,
    play: (action) => rig.command({ action }),
  });
  if (onOpen) handle.addEventListener("click", onOpen);
  const media = view.matchMedia("(prefers-reduced-motion: reduce)");
  const motion = () => pet.setReducedMotion(media.matches);
  const visibility = () => pet.suspend(doc.hidden);
  function render() {
    const { hidden, position, side } = pet.getSnapshot();
    host.hidden = hidden;
    host.style.top = position ? `${position.y}px` : "auto";
    host.style.bottom = position ? "auto" : "max(12px, env(safe-area-inset-bottom))";
    host.style.left = position ? `${position.x}px` : side === "left" ? "12px" : "auto";
    host.style.right = !position && side === "right" ? "12px" : "auto";
  }
  media.addEventListener("change", motion);
  doc.addEventListener("visibilitychange", visibility);
  const unsubscribe = pet.subscribe(render);
  motion();
  visibility();
  pet.start();
  render();
  let destroyed = false;
  return {
    ...pet,
    element: host,
    command(command) {
      return !destroyed && rig.command(command);
    },
    setSkin(value, settings) {
      if (destroyed) return;
      const next = value === undefined ? makeSkin() : readSkin(value);
      const nextRules = rules(next, settings);
      rig.destroy();
      current = next;
      world.setRules(next.world ?? {});
      pet.setClips(next.actions);
      pet.setAppearances(appearances(next));
      pet.setBehavior(nextRules);
      rig = drawSkin(next);
    },
    setPlaces(places) {
      world.setPlaces(places);
    },
    show() {
      pet.setHidden(false);
    },
    hide() {
      pet.setHidden(true);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      unbindMenu();
      unbind();
      rig.destroy();
      world.destroy();
      unsubscribe();
      pet.stop();
      media.removeEventListener("change", motion);
      doc.removeEventListener("visibilitychange", visibility);
      if (onOpen) handle.removeEventListener("click", onOpen);
      host.remove();
    },
  };
}
