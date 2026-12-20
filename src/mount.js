import { bindPet, createPetState } from "./behavior.js";
import { createGestures, getControls } from "./command.js";
import { bindPetMenu } from "./menu.js";
import { rememberPet } from "./preferences.js";
import { makeSkin } from "./presets.js";
import { mountRig } from "./rig.js";
import { readSkin, resolveSkinBehavior } from "./skin.js";
import { bindWardrobe } from "./wardrobe.js";
import { createPetWorld } from "./world.js";

export function createPet(
  target,
  {
    skin,
    behavior,
    side = "right",
    onOpen,
    storageKey,
    insets,
    gestures: options,
    menuItems,
    onMenuChange,
    wardrobe,
  } = {},
) {
  let current = skin === undefined ? makeSkin() : readSkin(skin);
  const appearances = (value) => [
    "default",
    ...Object.keys(value.outfits).filter((x) => x !== "default"),
  ];
  const pet = createPetState(appearances(current), resolveSkinBehavior(current, behavior));
  pet.setClips(current.actions);
  pet.dock(side);
  let destroyed = false;
  const command = (value) => !destroyed && rig.command(value);
  const gestures = createGestures({ getAvailableActions: pet.getActions, command }, options);
  const forget = rememberPet(pet, storageKey);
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
  const line = doc.createElement("span");
  line.setAttribute("role", "status");
  line.className = "pet-line";
  const menu = doc.createElement("button");
  menu.type = "button";
  menu.className = "pet-menu-trigger";
  menu.textContent = "Pet menu";
  const style = doc.createElement("style");
  style.textContent = `
    :host { position:fixed; z-index:var(--pet-layer,40); display:grid; justify-items:center;
      gap:4px; font:14px system-ui; }
    :host([hidden]), [hidden] { display:none; }
    button { font:inherit; color:CanvasText; cursor:pointer; }
    button:focus-visible { outline:3px solid Highlight; outline-offset:3px; }
    .pet-art { border:0; padding:0; background:none; touch-action:none; cursor:grab; }
    .pet-art span { display:block; width:var(--pet-size,96px); }
    .pet-line { position:absolute; bottom:100%; background:Canvas; color:CanvasText;
      width: min(100%, 28ch); padding:6px; overflow-wrap:anywhere; pointer-events:none; border-radius:8px; }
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
  root.append(style, line, handle, menu);
  target.append(host);
  let busy = false;
  const viewport = () => ({
    width: doc.documentElement.clientWidth,
    height: view.innerHeight,
    margin: 8,
    insets: insets?.(),
  });
  const world = createPetWorld(pet, {
    getBody: () => host.getBoundingClientRect(),
    getViewport: viewport,
    rules: current.world,
    onBusy(value) {
      busy = value;
      visibility();
    },
  });
  render();
  const unbind = bindPet(host, handle, art, pet, { world, insets });
  const unbindMenu = bindPetMenu(handle, pet, {
    trigger: menu,
    actions: gestures.actions,
    play: gestures.play,
    items: menuItems,
    onOpenChange(open) {
      if (open) changes?.cancel();
      onMenuChange?.(open);
    },
  });
  if (onOpen) handle.addEventListener("click", onOpen);
  const media = view.matchMedia("(prefers-reduced-motion: reduce)");
  const motion = () => pet.setReducedMotion(media.matches);
  const visibility = () => pet.suspend(doc.hidden || busy);
  function render() {
    const { hidden, position, side, action } = pet.getSnapshot();
    const words = (action && current.actions[action]?.line) || "";
    line.hidden = !words;
    if (words !== line.textContent) line.textContent = words;
    host.hidden = hidden;
    host.style.top = position ? `${position.y}px` : "auto";
    if (position) {
      host.style.left = `${position.x}px`;
      host.style.bottom = host.style.right = "auto";
    } else {
      const reserved = insets?.();
      host.style.bottom = `max(${12 + (reserved?.bottom ?? 0)}px, env(safe-area-inset-bottom))`;
      host.style[side] = `${12 + (reserved?.[side] ?? 0)}px`;
      host.style[side === "left" ? "right" : "left"] = "auto";
    }
  }
  if (insets) view.addEventListener("resize", render);
  media.addEventListener("change", motion);
  doc.addEventListener("visibilitychange", visibility);
  const unsubscribe = pet.subscribe(render);
  motion();
  visibility();
  pet.start();
  render();
  let changes;
  return {
    ...pet,
    element: host,
    command,
    gestures,
    changeOutfit(name) {
      if (destroyed) return Promise.resolve(false);
      changes ??= bindWardrobe({ ...pet, command }, art, world, viewport, wardrobe);
      return changes.change(appearances(current), name);
    },
    cancelChange() {
      changes?.cancel();
    },
    setBusy: world.setBusy,
    setSkin(value, settings = behavior) {
      if (destroyed) return;
      const next = value === undefined ? makeSkin() : readSkin(value);
      const nextRules = resolveSkinBehavior(next, settings);
      changes?.cancel();
      gestures.clear();
      rig.destroy();
      current = next;
      world.setRules(next.world ?? {});
      pet.setClips(next.actions);
      pet.setAppearances(appearances(next));
      pet.setBehavior(nextRules);
      rig = drawSkin(next);
    },
    setBehavior(settings) {
      pet.setBehavior(resolveSkinBehavior(current, settings));
    },
    setPlaces: world.setPlaces,
    getCapabilities: () => getControls(current),
    getEnvironment: world.getEnvironment,
    observe: world.observe,
    show() {
      pet.setHidden(false);
    },
    hide() {
      pet.setHidden(true);
    },
    destroy() {
      if (destroyed) return;
      changes?.destroy();
      destroyed = true;
      forget();
      unbindMenu();
      unbind();
      rig.destroy();
      world.destroy();
      unsubscribe();
      pet.stop();
      media.removeEventListener("change", motion);
      if (insets) view.removeEventListener("resize", render);
      doc.removeEventListener("visibilitychange", visibility);
      if (onOpen) handle.removeEventListener("click", onOpen);
      host.remove();
    },
  };
}
