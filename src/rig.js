import { attentionPose, blinkParts, gazeBone, partZone } from "./attention.js";
import { createPetState } from "./behavior.js";
import { readCommand } from "./command.js";
import { readSkin, sampleAction } from "./skin.js";

const NS = "http://www.w3.org/2000/svg";

/** Joint-based 2D renderer. Artwork and motion come from validated JSON, not executable templates. */
export function mountRig(target, value, { pet: shared, label, interactive = false, onPoint } = {}) {
  const skin = readSkin(value);
  const pet = shared ?? createPetState(["default"], skin.behavior);
  if (!shared) {
    pet.setClips(skin.actions);
    pet.setAuto(false);
    pet.start();
  }
  const doc = target.ownerDocument;
  const view = doc.defaultView;
  const svg = doc.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 " + skin.width + " " + skin.height);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", label || skin.name);
  svg.style.width = "100%";
  svg.style.height = "100%";
  svg.style.overflow = "visible";
  const bones = new Map(),
    parts = new Map();
  // Build nested groups for real parent/child motion. Part order inside each joint is paint order.
  for (const bone of skin.bones) {
    const group = doc.createElementNS(NS, "g");
    group.dataset.bone = bone.id;
    bones.set(bone.id, group);
    (bone.parent ? bones.get(bone.parent) : svg).append(group);
    for (const part of skin.parts.filter((p) => p.bone === bone.id)) {
      const node = doc.createElementNS(NS, part.shape === "sprite" ? "svg" : part.shape);
      node.dataset.part = part.id;
      node.dataset.zone = partZone(skin, part);
      if (part.shape === "sprite") node.append(doc.createElementNS(NS, "image"));
      parts.set(part.id, node);
      group.append(node);
    }
  }
  target.append(svg);
  let action = "idle",
    expression = null,
    outfit = null,
    manualPose = null;
  let start = performance.now(),
    raf = 0,
    destroyed = false,
    finished = false;
  let lastStateKey = "";
  let lastAppearance;
  const eyes = blinkParts(skin);
  const head = bones.get(gazeBone(skin)) || svg;
  const paint = (node, key, value) => {
    if (value === undefined) {
      if (node.hasAttribute(key)) node.removeAttribute(key);
    } else if (node.getAttribute(key) !== String(value)) node.setAttribute(key, String(value));
  };
  const media = view.matchMedia("(prefers-reduced-motion: reduce)");
  let pointer = { x: 0, y: 0, near: 0, bone: "", zone: "" };
  let gaze = { x: 0, y: 0, near: 0 };
  let nextBlink = performance.now() + 2200 + Math.random() * 3500;
  let blinkStart = 0;
  const allowed = () => {
    const state = pet.getSnapshot();
    return (
      !destroyed &&
      !doc.hidden &&
      !media.matches &&
      !state?.reducedMotion &&
      !state?.paused &&
      !state?.suspended &&
      !state?.hidden &&
      !state?.dragging
    );
  };
  const canLook = () => allowed() && pet.getSnapshot().phase === "idle";
  function draw(progress) {
    const pose = sampleAction(skin, action, progress);
    for (const extra of [
      outfit && skin.outfits[outfit],
      pet.getSnapshot().settling && skin.expressions[pet.getSnapshot().mood],
      expression && skin.expressions[expression],
      manualPose,
    ]) {
      if (!extra) continue;
      for (const [id, patch] of Object.entries(extra.bones)) Object.assign(pose.bones[id], patch);
      for (const [id, patch] of Object.entries(extra.parts)) Object.assign(pose.parts[id], patch);
    }
    if (interactive && canLook()) {
      for (const key of ["x", "y", "near"]) gaze[key] += (pointer[key] - gaze[key]) * 0.18;
      const look = attentionPose(skin, {
        ...pointer,
        ...gaze,
        mood: pet.getSnapshot().mood || skin.nature?.mood,
      });
      for (const [id, patch] of Object.entries(look.bones)) {
        if (manualPose?.bones[id]) continue;
        const b = skin.bones.find((item) => item.id === id),
          p = pose.bones[id];
        p.rotate = Math.max(b.min, Math.min(b.max, p.rotate + patch.rotate));
        p.y = Math.max(-(b.travel || 0), Math.min(b.travel || 0, p.y + patch.y));
      }
      if (!expression && action !== "fold-logo")
        for (const [id, patch] of Object.entries(look.parts)) {
          if (manualPose?.parts[id]) continue;
          // A blink remains closed while the pupils follow the pointer.
          if (pose.parts[id].ry <= 1) delete patch.ry;
          Object.assign(pose.parts[id], patch);
        }
    } else gaze = { x: 0, y: 0, near: 0 };
    if (interactive && allowed() && !expression) {
      const now = performance.now();
      if (now >= nextBlink) {
        blinkStart = now;
        nextBlink = now + 2400 + Math.random() * 4000;
      }
      const blink = blinkStart ? Math.sin(Math.PI * Math.min(1, (now - blinkStart) / 160)) : 0;
      if (blink > 0)
        for (const id of eyes) {
          if (manualPose?.parts[id]) continue;
          const eye = pose.parts[id];
          if (eye.opacity !== 0 && eye.ry > 1) eye.ry = Math.max(0.5, eye.ry * (1 - blink));
        }
    }
    for (const bone of skin.bones) {
      const p = pose.bones[bone.id];
      paint(
        bones.get(bone.id),
        "transform",
        "translate(" +
          (bone.x + p.x) +
          " " +
          (bone.y + p.y) +
          ") rotate(" +
          p.rotate +
          ") scale(" +
          (bone.scaleX ?? 1) * p.scaleX +
          " " +
          (bone.scaleY ?? 1) * p.scaleY +
          ")",
      );
    }
    for (const [name, values] of Object.entries(pose.parts)) {
      const node = parts.get(name);
      if (node.tagName === "svg") {
        const {
          width,
          height,
          columns,
          rows,
          frame,
          href,
          x = 0,
          y = 0,
          opacity = 1,
          pixelated = 0,
        } = values;
        for (const [key, v] of Object.entries({
          x,
          y,
          width,
          height,
          opacity,
          viewBox: `${(frame % columns) * width} ${Math.floor(frame / columns) * height} ${width} ${height}`,
          overflow: "hidden",
        }))
          paint(node, key, v);
        const picture = node.firstElementChild;
        for (const [key, v] of Object.entries({
          href,
          width: width * columns,
          height: height * rows,
          preserveAspectRatio: "none",
        }))
          paint(picture, key, v);
        const imageRendering = pixelated ? "pixelated" : "auto";
        if (picture.style.imageRendering !== imageRendering)
          picture.style.imageRendering = imageRendering;
        continue;
      }
      // Clear old optional attributes as a face or outfit changes.
      for (const attr of [...node.attributes])
        if (!attr.name.startsWith("data-") && !Object.hasOwn(values, attr.name))
          node.removeAttribute(attr.name);
      for (const [key, value] of Object.entries(values)) paint(node, key, value);
      const pointerEvents = values.opacity === 0 ? "none" : "";
      if (node.style.pointerEvents !== pointerEvents) node.style.pointerEvents = pointerEvents;
    }
  }
  function tick(now, schedule = true) {
    if (schedule) raf = 0;
    if (!allowed()) {
      draw(0);
      return;
    }
    const clip = skin.actions[action];
    const elapsed = Math.max(0, now - start) / clip.duration;
    draw(clip.repeat ? elapsed % 1 : Math.min(1, elapsed));
    if (!clip.repeat && elapsed >= 1) {
      finished = true;
      if (!interactive || gaze.near < 0.001) return;
    }
    if (schedule) raf = view.requestAnimationFrame(tick);
  }
  function run() {
    view.cancelAnimationFrame(raf);
    raf = 0;
    if (!allowed()) {
      pointer = { x: 0, y: 0, near: 0, bone: "", zone: "" };
      svg.dataset.hoverPart = "";
      svg.dataset.hoverZone = "";
      draw(0);
      return;
    }
    if (!finished) raf = view.requestAnimationFrame(tick);
    else draw(1);
  }
  function sync(force = false) {
    const state = pet.getSnapshot();
    const next =
      state?.phase !== undefined && state.phase !== "idle" ? state.phase : state?.action || "idle";
    const key =
      String(state?.settling) +
      "|" +
      (state?.mood || "") +
      "|" +
      next +
      "|" +
      (state?.actionVersion ?? "") +
      "|" +
      (state?.appearance || "") +
      "|" +
      String(allowed());
    if (force || key !== lastStateKey) {
      lastStateKey = key;
      action = Object.hasOwn(skin.actions, next) ? next : "idle";
      start = performance.now();
      finished = false;
      if (!canLook()) pointer = { x: 0, y: 0, near: 0, bone: "", zone: "" };
      if (state?.appearance !== lastAppearance) {
        lastAppearance = state?.appearance;
        outfit = Object.hasOwn(skin.outfits, lastAppearance) ? lastAppearance : null;
      }
      run();
    }
  }
  const unsubscribe = pet.subscribe(sync);
  function point(event) {
    if (event.pointerType === "touch" || event.buttons || !canLook()) return;
    const matrix = head.getScreenCTM();
    if (!matrix) return;
    const local = new view.DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const box = svg.getBoundingClientRect();
    const distance = Math.hypot(
      Math.max(box.left - event.clientX, 0, event.clientX - box.right),
      Math.max(box.top - event.clientY, 0, event.clientY - box.bottom),
    );
    const hit = event.composedPath()[0];
    const part = svg.contains(hit) ? hit.closest?.("[data-part]") : null;
    const bone = part?.closest("[data-bone]")?.dataset.bone || "";
    pointer = {
      x: local.x,
      y: local.y,
      near: Math.max(0, 1 - distance / 220),
      bone,
      zone: part?.dataset.zone || "",
    };
    svg.dataset.hoverPart = part?.dataset.part || "";
    svg.dataset.hoverZone = pointer.zone;
    onPoint?.({ part: part?.dataset.part || "", bone, zone: pointer.zone, near: pointer.near });
    if (!raf) raf = view.requestAnimationFrame(tick);
  }
  function leavePage() {
    pointer = { ...pointer, near: 0, zone: "", bone: "" };
    svg.dataset.hoverPart = "";
    svg.dataset.hoverZone = "";
    onPoint?.({ part: "", bone: "", zone: "", near: 0 });
    if (allowed() && !raf) raf = view.requestAnimationFrame(tick);
  }
  if (interactive) {
    doc.addEventListener("pointermove", point, { passive: true });
    doc.addEventListener("pointerleave", leavePage);
    view.addEventListener("blur", leavePage);
  }
  const resume = () => {
    start = performance.now();
    finished = false;
    sync(true);
  };
  doc.addEventListener("visibilitychange", resume);
  media.addEventListener("change", resume);
  draw(0);
  sync(true);
  return {
    element: svg,
    skin,
    command(command) {
      command = readCommand(skin, command);
      const pose = command.pose;
      if (command.reset) {
        expression = null;
        outfit = null;
        manualPose = null;
        pet.clearAction();
      }
      if (command.expression !== undefined) expression = command.expression;
      if (command.outfit !== undefined) outfit = command.outfit;
      if (command.pose !== undefined) manualPose = pose;
      let played = true;
      if (command.action) {
        const clip = skin.actions[command.action];
        played = allowed() && pet.playClip(command.action, clip.duration, clip.repeat);
      }
      if (finished) draw(1);
      else tick(performance.now(), false);
      run();
      return played;
    },
    destroy() {
      destroyed = true;
      if (!shared) pet.stop();
      view.cancelAnimationFrame(raf);
      unsubscribe();
      doc.removeEventListener("visibilitychange", resume);
      media.removeEventListener("change", resume);
      doc.removeEventListener("pointermove", point);
      doc.removeEventListener("pointerleave", leavePage);
      view.removeEventListener("blur", leavePage);
      svg.remove();
    },
  };
}

/** Optional offline phrase helper. This is a small command map, not language understanding or AI. */
export function commandFromText(text, skin) {
  if (typeof text !== "string" || text.length > 500)
    throw new TypeError("Use a short action phrase.");
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9 _-]/g, " ")
    .trim();
  const exact = words.replaceAll(" ", "-");
  if (Object.hasOwn(skin.actions, exact)) return { action: exact };
  for (const [word, action] of [
    ["wave", "wave"],
    ["dance", "dance"],
    ["happy", "happy"],
    ["shy", "shy"],
    ["rest", "rest"],
    ["look", "look"],
  ]) {
    if (new RegExp("\\b" + word + "\\b").test(words) && Object.hasOwn(skin.actions, action))
      return { action };
  }
  for (const name of Object.keys(skin.expressions))
    if (words === name || words === "show " + name) return { expression: name };
  throw new TypeError(
    "No matching action. Use an action name or connect your own AI command adapter.",
  );
}
