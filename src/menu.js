import { actions as defaultActions } from "./behavior.js";

let menuCount = 0;
/** Local pet controls. Native popover handles outside clicks, Escape and the top layer. */
export function bindPetMenu(
  handle,
  pet,
  {
    trigger,
    actions = () => defaultActions,
    play = (action) => pet.act(action),
    items,
    onOpenChange,
  } = {},
) {
  const doc = handle.ownerDocument;
  const menu = doc.createElement("div");
  menu.className = "pet-menu";
  menu.id = `pet-menu-${++menuCount}`;
  const native = typeof menu.showPopover === "function";
  if (native) menu.setAttribute("popover", "auto");
  else {
    menu.hidden = true;
    menu.style.zIndex = "2147483647";
  }
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", "Pet controls");
  const style = doc.createElement("style");
  style.textContent = `
    .pet-menu { position:fixed; inset:auto; margin:0; box-sizing:border-box; width:252px;
      max-width:calc(100vw - 16px); max-height:min(520px, calc(100dvh - 32px)); overflow:auto;
      padding:8px; border:1px solid #41434a; border-radius:12px;
      color:var(--pet-menu-text,#f4f4f5); background:var(--pet-menu-bg,#191b20); box-shadow:0 12px 40px #0005; font:14px/1.4 system-ui; }
    .pet-menu button { display:block; box-sizing:border-box; width:100%; min-height:32px;
      border:0; border-radius:6px; padding:6px 12px; text-align:left; background:transparent;
      color:inherit; font:inherit; cursor:pointer; }
    @media (any-pointer:coarse) { .pet-menu button { min-height:44px; } }
    .pet-menu button:hover,.pet-menu button:focus-visible { background:#33363d; outline:2px solid #b8c4ff; outline-offset:-2px; }
    .pet-menu button:disabled { opacity:.4; cursor:default; }
    .pet-menu [aria-checked=true]::after { content:"✓"; float:right; color:#d4ff7f; }
    .pet-menu p { margin:6px 12px 10px; font-size:12px; color:#b4b6be; }
    .pet-menu hr { border:0; border-top:1px solid #41434a; margin:8px; }
  `;
  const root = handle.getRootNode();
  (root.host ? root : doc.body).append(style, menu);
  const controls = [handle, trigger].filter(Boolean);
  const old = controls.map((node) => [
    node,
    ...["aria-haspopup", "aria-expanded", "aria-controls"].map((name) => node.getAttribute(name)),
  ]);
  for (const node of controls) {
    node.setAttribute("aria-haspopup", "menu");
    node.setAttribute("aria-expanded", "false");
    node.setAttribute("aria-controls", menu.id);
  }
  let opener = handle;
  const close = () => {
    if (native) menu.hidePopover();
    else menu.hidden = true;
    expanded(false);
  };
  function expanded(open) {
    if (handle.getAttribute("aria-expanded") === String(open)) return;
    for (const node of controls) node.setAttribute("aria-expanded", String(open));
    onOpenChange?.(open);
  }
  function outside(event) {
    if (!event.composedPath().includes(menu)) close();
  }
  function button(label, run, disabled = false, checked) {
    const node = doc.createElement("button");
    node.type = "button";
    node.textContent = label;
    node.disabled = disabled;
    node.tabIndex = -1;
    node.setAttribute("role", checked === undefined ? "menuitem" : "menuitemcheckbox");
    if (checked !== undefined) node.setAttribute("aria-checked", String(checked));
    node.addEventListener("click", () => {
      if (run() === false) {
        menu.querySelector("p").textContent = "The moves are resting. Try again shortly.";
        return;
      }
      close();
      opener.focus({ preventScroll: true });
    });
    menu.append(node);
  }
  function open(event) {
    event.preventDefault();
    opener = event.currentTarget;
    menu.replaceChildren();
    const state = pet.getSnapshot();
    const note = doc.createElement("p");
    note.textContent = `${state.mood} · Energy ${state.energy} · Comfort ${state.comfort}`;
    menu.append(note);
    const blocked =
      state.paused ||
      state.reducedMotion ||
      state.hidden ||
      state.suspended ||
      state.dragging ||
      state.phase !== "idle";
    button("Choose a move", () => pet.surprise(), blocked);
    button("Random idle moves", () => pet.setAuto(!pet.getSnapshot().auto), false, state.auto);
    button(state.paused ? "Resume movement" : "Pause movement", () =>
      pet.setPaused(!pet.getSnapshot().paused),
    );
    button("Reset mood and energy", () => pet.settle());
    button("Reset position", () => pet.dock(state.side));
    for (const item of items?.() ?? []) button(item.label, item.run, Boolean(item.disabled));
    menu.append(doc.createElement("hr"));
    for (const action of actions())
      button(
        action.replaceAll("-", " ").replace(/^./, (letter) => letter.toUpperCase()),
        () => play(action),
        blocked,
      );
    menu.append(doc.createElement("hr"));
    button("Close menu", () => {});
    if (native) {
      if (!menu.matches(":popover-open")) menu.showPopover();
    } else menu.hidden = false;
    expanded(true);
    const box = opener.getBoundingClientRect();
    const x = event.type === "contextmenu" && event.clientX ? event.clientX : box.left;
    const y = event.type === "contextmenu" && event.clientY ? event.clientY : box.bottom;
    const bounds = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(x, doc.documentElement.clientWidth - bounds.width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, doc.defaultView.innerHeight - bounds.height - 8))}px`;
    menu.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
  }
  function key(event) {
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) open(event);
  }
  function navigate(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      opener.focus({ preventScroll: true });
      return;
    }
    if (event.key === "Tab") {
      close();
      opener.focus({ preventScroll: true });
      return;
    }
    const items = [...menu.querySelectorAll("button:not(:disabled)")];
    let index = items.indexOf(menu.getRootNode().activeElement);
    if (event.key === "ArrowDown") index = (index + 1) % items.length;
    else if (event.key === "ArrowUp") index = (index + items.length - 1) % items.length;
    else if (event.key === "Home") index = 0;
    else if (event.key === "End") index = items.length - 1;
    else return;
    event.preventDefault();
    items[index]?.focus();
  }
  function toggle(event) {
    expanded(event.newState === "open");
  }
  handle.addEventListener("contextmenu", open);
  handle.addEventListener("keydown", key);
  trigger?.addEventListener("click", open);
  menu.addEventListener("keydown", navigate);
  menu.addEventListener("toggle", toggle);
  if (!native) doc.addEventListener("pointerdown", outside);
  return () => {
    close();
    if (!native) doc.removeEventListener("pointerdown", outside);
    handle.removeEventListener("contextmenu", open);
    handle.removeEventListener("keydown", key);
    trigger?.removeEventListener("click", open);
    for (const [node, ...values] of old)
      ["aria-haspopup", "aria-expanded", "aria-controls"].forEach((name, i) => {
        if (values[i] === null) node.removeAttribute(name);
        else node.setAttribute(name, values[i]);
      });
    menu.remove();
    style.remove();
  };
}
