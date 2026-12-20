import { createPetState } from "../src/behavior.js";
import { makeStarter, starters } from "../src/bodies.js";
import { addEffect, saveMove, setSignature } from "../src/editor.js";
import { makeEditPrompt } from "../src/guide.js";
import { mountRig } from "../src/rig.js";
import { readSkin, resolveSkinBehavior, sampleAction } from "../src/skin.js";
import { addJoint, blankSkin, importFile, removeJoint } from "./edit.js";

const $ = (id) => document.getElementById(id);
const buttons = (parent) => Array.from(parent.querySelectorAll("button"));
const title = (value) => value.replaceAll("-", " ").replace(/^./, (c) => c.toUpperCase());
const status = (message, error = false) => {
  $("status").dataset.error = String(error);
  $("status").textContent = message;
};
function run(fn) {
  return async (event) => {
    try {
      await fn(event);
    } catch (error) {
      status(error.message, true);
    }
  };
}
function options(id, values, current) {
  const select = $(id);
  select.replaceChildren(...values.map((value) => new Option(title(value), value)));
  if (values.includes(current)) select.value = current;
}
let skin,
  pet,
  rig,
  paused = false,
  undo,
  source,
  pack,
  fan,
  group,
  revision = 0;
const prefersQuiet = matchMedia("(prefers-reduced-motion: reduce)");
const selectTab = (id) => {
  $("edit").scrollTop = 0;
  for (const button of buttons(document.querySelector("nav"))) {
    $(button.dataset.tab).hidden = button.dataset.tab !== id;
    button.setAttribute("aria-pressed", String(!$(button.dataset.tab).hidden));
  }
};
for (const button of buttons(document.querySelector("nav")))
  button.onclick = () => selectTab(button.dataset.tab);
selectTab("nature");
function updateState() {
  const { action, mood, feelings, reason } = pet.getState();
  const line = action && skin.actions[action]?.line;
  $("line-view").hidden = !line;
  if ($("line-view").textContent !== (line || "")) $("line-view").textContent = line || "";
  $("mood").textContent = [
    title(mood),
    action && title(action),
    reason.startsWith("touch:") && title(reason.slice(6)),
  ]
    .filter(Boolean)
    .join("  ·  ");
  for (const [key, value] of Object.entries(feelings)) {
    let meter = $("feelings").querySelector(`[data-feeling="${key}"]`);
    if (!meter) {
      const label = document.createElement("label");
      meter = document.createElement("meter");
      meter.dataset.feeling = key;
      meter.setAttribute("aria-label", title(key));
      meter.max = 100;
      const amount = document.createElement("span");
      amount.setAttribute("aria-hidden", "true");
      label.append(title(key), meter, amount);
      $("feelings").append(label);
    }
    meter.value = value;
    meter.nextElementSibling.textContent = value;
  }
  for (const b of buttons($("moves"))) b.setAttribute("aria-pressed", String(b.value === action));
}
function show(next, message, save = true, link = source) {
  next = readSkin(next);
  if (save && skin) undo = { skin, source };
  source = link;
  if (source && source.pack !== group) listPets(source.pack);
  $("undo").disabled = !undo;
  revision++;
  rig?.destroy();
  pet?.stop();
  if (skin?.id !== next.id) chooseVoice(next.id);
  skin = next;
  pet = createPetState(["default"], resolveSkinBehavior(skin));
  pet.setClips(skin.actions);
  pet.setReducedMotion(prefersQuiet.matches);
  pet.setPaused(paused);
  pet.start();
  rig = mountRig($("art"), skin, {
    pet,
    interactive: true,
    onPoint: ({ zone }) => (zone ? pet.hover(zone) : pet.leave()),
  });
  pet.subscribe(updateState);
  $("name").textContent = skin.name;
  $("name").classList.toggle("long", skin.name.length > 15);
  $("share").hidden = !source || source.id !== skin.id || (source.pack && !source.pack.slug);
  $("share").textContent = source?.pack ? "Copy pack link" : "Copy starter link";
  $("info").textContent = `${skin.bones.length} joints · ${skin.parts.length} parts`;
  $("traits").textContent = skin.nature?.traits || "Tune how this pet reacts to you.";
  $("code").value = JSON.stringify(skin, null, 2);
  $("sliders").replaceChildren();
  for (const [key, value] of Object.entries(pet.getPersonality())) {
    const label = document.createElement("label"),
      input = document.createElement("input"),
      out = document.createElement("output");
    label.className = "trait";
    input.type = "range";
    input.value = value;
    input.setAttribute("aria-label", title(key));
    input.oninput = () => {
      out.value = input.value;
      input.style.setProperty("--level", input.value + "%");
    };
    input.oninput();
    input.onchange = run(() => {
      const config = resolveSkinBehavior(skin);
      config.personality[key] = Number(input.value);
      const next = readSkin({
        ...skin,
        behavior: { ...skin.behavior, personality: config.personality },
      });
      undo = { skin, source };
      skin = next;
      revision++;
      $("undo").disabled = false;
      pet.setBehavior(resolveSkinBehavior(next));
      $("code").value = JSON.stringify(skin, null, 2);
      status("Trait updated. Export JSON to keep it.");
    });
    label.append(key, input, out);
    $("sliders").append(label);
  }
  $("memory").checked = skin.behavior?.memory?.rememberInteractions ?? false;
  const actions = Object.keys(skin.actions);
  $("moves").replaceChildren();
  for (const action of actions.filter((id) => !["idle", "talking", "thinking"].includes(id))) {
    const b = document.createElement("button");
    b.textContent = title(action);
    b.toggleAttribute("data-signature", action === skin.nature?.signature);
    b.value = action;
    b.onclick = () => play(action);
    if (action === skin.nature?.signature) $("moves").prepend(b);
    else $("moves").append(b);
  }
  markSelected();
  options("clip", actions, undo?.skin.id === skin.id ? $("clip").value : skin.nature?.signature);
  for (const id of ["joint", "moving"])
    options(
      id,
      skin.bones.map((b) => b.id),
      $(id).value || skin.bodyRoles?.head,
    );
  const outfits = Object.keys(skin.outfits).filter((name) => name !== "default");
  options("outfit", ["default", ...outfits]);
  $("outfit").disabled = !outfits.length;
  options(
    "part",
    skin.parts.map((p) => p.id),
    $("part").value,
  );
  updateBody();
  updateClip();
  updateState();
  status(message);
}
function change(edit) {
  const copy = structuredClone(skin);
  edit(copy);
  show(copy, "Changes applied. Export JSON to keep them.");
}
function play(action) {
  if (!rig.command({ pose: null, action }))
    status("Resume motion to play. You can still preview frames in Motion.");
  else status("Playing " + action + ". Tap the pet to interrupt.");
}
$("art").onclick = (event) => {
  const id = event.target.closest("[data-bone]")?.dataset.bone;
  if (id && !$("body").hidden) {
    $("joint").value = id;
    updateBody();
  } else if (id && !$("motion").hidden) {
    $("moving").value = id;
    const part = event.target.closest("[data-part]");
    if (part) $("part").value = part.dataset.part;
    changeFrame();
  } else pet.tap();
};
$("memory").onchange = run(() =>
  change((copy) => {
    copy.behavior ??= {};
    copy.behavior.memory = { ...copy.behavior.memory, rememberInteractions: $("memory").checked };
  }),
);
$("reset").onclick = () => pet.settle();
prefersQuiet.onchange = () => pet.setReducedMotion(prefersQuiet.matches);
$("pause").onclick = () => {
  paused = !paused;
  pet.setPaused(paused);
  $("pause").textContent = paused ? "Resume" : "Pause";
  $("pause").setAttribute("aria-pressed", String(paused));
};
function updateBody() {
  const id = $("joint").value;
  const bone = skin.bones.find((b) => b.id === id);
  $("remove").disabled = bone.parent === null;
  $("bone").replaceChildren();
  for (const [key, label] of Object.entries({
    x: "Left / right",
    y: "Up / down",
    scaleX: "Width",
    scaleY: "Height",
    min: "Min angle",
    max: "Max angle",
    travel: "Travel",
  })) {
    const field = document.createElement("label"),
      input = document.createElement("input");
    input.type = "number";
    input.step = key.startsWith("scale") ? "0.05" : "1";
    input.value = bone[key] ?? (key === "travel" ? 0 : 1);
    input.onchange = run(() =>
      change((copy) => {
        copy.bones.find((b) => b.id === id)[key] = input.valueAsNumber;
      }),
    );
    field.append(label, input);
    $("bone").append(field);
  }
  $("colors").replaceChildren();
  const colors = new Set(
    skin.parts
      .flatMap(({ attrs }) => [attrs.fill, attrs.stroke])
      .filter((color) => /^#[a-f0-9]{6}$/i.test(color)),
  );
  for (const color of colors) {
    const input = document.createElement("input");
    input.type = "color";
    input.value = color;
    input.title = "Replace " + color;
    input.setAttribute("aria-label", input.title);
    input.onchange = run(() =>
      change((copy) => {
        const replace = (attrs) => {
          for (const key of ["fill", "stroke"]) if (attrs[key] === color) attrs[key] = input.value;
        };
        for (const part of copy.parts) replace(part.attrs);
        for (const pose of [
          ...Object.values(copy.outfits),
          ...Object.values(copy.expressions),
          ...Object.values(copy.actions).flatMap((a) => a.frames.map((f) => f.pose)),
        ])
          for (const attrs of Object.values(pose.parts)) replace(attrs);
      }),
    );
    $("colors").append(input);
  }
  if (!colors.size) $("colors").textContent = "This skin has no editable colors.";
}
$("joint").onchange = updateBody;
$("add").onclick = run(() => {
  const id = $("joint-name").value.trim();
  show(addJoint(skin, $("joint").value, id), "Added " + id);
  $("joint-name").value = "";
  $("joint").value = id;
  updateBody();
});
$("remove").onclick = run(() =>
  show(removeJoint(skin, $("joint").value), "Removed the joint and its children."),
);
$("outfit").onchange = () =>
  rig.command({ outfit: $("outfit").value === "default" ? null : $("outfit").value });
const clip = () => skin.actions[$("clip").value];
const fields = { angle: "rotate", x: "x", y: "y", scaleX: "scaleX", scaleY: "scaleY" };
function updateAngle() {
  const id = $("moving").value;
  const { min, max, travel = 0 } = skin.bones.find((b) => b.id === id);
  const frame = clip().frames[Number($("frame").value)];
  updatePart();
  $("angle").min = min;
  $("angle").max = max;
  for (const key of ["x", "y"]) {
    $(key).min = -travel;
    $(key).max = travel;
    $(key).disabled = !travel;
    $(key).title = travel ? "" : "Set Travel in Body to allow this joint to move.";
  }
  for (const [field, key] of Object.entries(fields))
    $(field).value = frame.pose.bones[id]?.[key] ?? (key.startsWith("scale") ? 1 : 0);
  $("time").value = frame.at * 100;
  updateTime();
}
function updatePart() {
  const part = skin.parts.find((p) => p.id === $("part").value);
  const attrs = clip().frames[$("frame").selectedIndex].pose.parts[part.id];
  $("cell-label").hidden = part.shape !== "sprite";
  if (part.shape === "sprite") {
    $("cell").max = part.attrs.columns * part.attrs.rows - 1;
    $("cell-range").textContent = "(0–" + $("cell").max + ")";
    $("cell").value = attrs?.frame ?? part.attrs.frame;
  }
  $("opacity").value = (attrs?.opacity ?? part.attrs.opacity) * 100;
  $("amount").value = $("opacity").value + "%";
}
$("part").onchange = updatePart;
$("opacity").oninput = () => {
  $("amount").value = $("opacity").value + "%";
};
function editPart(key, value) {
  editMove((next, index) => {
    const part = $("part").value;
    const parts = next.frames[index].pose.parts;
    parts[part] ??= {};
    parts[part][key] = value;
  });
}
$("opacity").onchange = run(() => editPart("opacity", $("opacity").valueAsNumber / 100));
$("cell").onchange = run(() => editPart("frame", $("cell").valueAsNumber));
function updateTime() {
  const time = $("time").valueAsNumber;
  $("progress").value = time + "%";
  const current = clip().frames.findIndex((f) => Math.round(f.at * 1000) === Math.round(time * 10));
  $("opacity").disabled = current === -1;
  $("add-effect").disabled = current === -1;
  $("insert").disabled = current !== -1 || clip().frames.length >= 120;
  $("delete-frame").disabled = current <= 0 || current === clip().frames.length - 1;
  for (const field of Object.keys(fields)) $(field).readOnly = current === -1;
  if (current === -1) status("Add a frame here to change this pose, or choose an existing frame.");
  if (current !== -1 && $("frame").selectedIndex !== current) {
    $("frame").selectedIndex = current;
    updateAngle();
  }
}
function updateClip(index = Number($("frame").value || 1)) {
  $("suggestion").hidden = true;
  const selected = $("clip").value === skin.nature?.signature;
  $("signature").disabled = selected;
  $("signature").textContent = selected ? "★ Signature" : "Make signature";
  $("signature").title = "Play this move when a task is done";
  $("duration").value = clip().duration;
  $("loop").checked = clip().repeat;
  $("smooth").checked = !!clip().smooth;
  $("line").value = clip().line ?? "";
  $("frame").replaceChildren(
    ...clip().frames.map(
      (f, i) => new Option(`#${i + 1} · ${Math.round(f.at * 1000) / 10}%`, String(i)),
    ),
  );
  $("frame").selectedIndex = Math.min(index, clip().frames.length - 1);
  updateAngle();
}
function preview() {
  pet.clearAction();
  rig.command({ pose: sampleAction(skin, $("clip").value, Number($("time").value) / 100) });
}
function changeFrame() {
  updateAngle();
  preview();
}
$("clip").onchange = () => {
  updateClip(1);
  preview();
};
$("add-effect").onclick = run(() => {
  const index = $("frame").selectedIndex;
  const next = addEffect(skin, $("moving").value, $("clip").value, index, $("effect").value);
  const id = next.bones.at(-1).id;
  show(next, "Effect added to this frame. Move or resize it below.");
  $("moving").value = $("joint").value = $("part").value = id;
  updateBody();
  updateClip(index);
  preview();
});
$("moving").onchange = changeFrame;
$("frame").onchange = changeFrame;
$("time").oninput = () => {
  updateTime();
  preview();
};
$("play").onclick = () => play($("clip").value);
$("stop").onclick = () => {
  rig.command({ reset: true });
  status("Stopped. Select a frame to keep editing.");
};
$("signature").onclick = run(() =>
  show(setSignature(skin, $("clip").value), "Signature set. This move plays on task completion."),
);
function createMove(copy) {
  const name = $("move-name").value.trim().replace(/\s+/g, "-").toLowerCase();
  if (!name) throw Error("Name your move first.");
  const next = copy
    ? clip()
    : {
        duration: 1200,
        repeat: false,
        frames: [0, 0.5, 1].map((at) => ({ at, pose: {} })),
      };
  show(
    saveMove(skin, name, next),
    copy
      ? "Move copied. The original is unchanged."
      : "Move added. Change a joint angle to pose the middle frame.",
  );
  $("move-name").value = "";
  $("clip").value = name;
  updateClip(1);
  preview();
  if (!matchMedia("(max-width:840px)").matches) $("angle").focus({ preventScroll: true });
}
$("create").onclick = run(() => createMove(false));
$("duplicate").onclick = run(() => createMove(true));
function editMove(edit) {
  const next = structuredClone(clip());
  const frameIndex = $("frame").selectedIndex;
  const focus = edit(next, frameIndex);
  show(
    saveMove(skin, $("clip").value, next, { replace: true }),
    "Move saved in this skin. Export JSON to keep it.",
  );
  updateClip(focus ?? frameIndex);
  preview();
}
function chooseVoice(id) {
  $("voice").value = id;
  if (!$("voice").value) $("voice").value = "";
}
if (document.body.hasAttribute("data-gallery"))
  run(async () => {
    const response = await fetch("./api/voices");
    if (!response.ok) throw Error("Could not load local dialogue styles.");
    const voices = await response.json();
    for (const { name, id } of voices.sort((a, b) => a.name.localeCompare(b.name)))
      $("voice").add(new Option(name, id));
    $("voice-picker").hidden = !voices.length;
    chooseVoice(skin.id);
  })();
$("voice").onchange = $("skip-line").onclick = () => {
  $("suggestion").hidden = true;
};
$("apply-line").onclick = run(() =>
  editMove((next) => {
    next.line = $("draft-text").textContent;
  }),
);
$("draft-line").onclick = run(async () => {
  const start = revision,
    voice = $("voice").value,
    move = $("clip").value,
    original = $("line").value;
  $("suggestion").hidden = true;
  $("draft-line").disabled = true;
  status("Asking your provider for one line…");
  try {
    const response = await fetch("./api/line", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        voice,
        move,
        name: skin.name,
        mood: pet.getState().mood,
        traits: skin.nature?.traits ?? "",
      }),
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error);
    if (
      start !== revision ||
      voice !== $("voice").value ||
      move !== $("clip").value ||
      original !== $("line").value
    )
      throw Error("Your edits changed. Request a new suggestion.");
    $("draft-text").textContent = result.line;
    $("suggestion").hidden = false;
    status("Review the line before using it.");
  } finally {
    $("draft-line").disabled = false;
  }
});
$("smooth").onchange = run(() =>
  editMove((next) => {
    next.smooth = $("smooth").checked;
  }),
);
$("line").onchange = run(() =>
  editMove((next) => {
    const line = $("line").value.trim();
    if (line) next.line = line;
    else delete next.line;
  }),
);
$("duration").onchange = run(() =>
  editMove((next) => {
    next.duration = $("duration").valueAsNumber;
  }),
);
$("loop").onchange = run(() =>
  editMove((next) => {
    next.repeat = $("loop").checked;
  }),
);
for (const [field, key] of Object.entries(fields))
  $(field).onchange = run(() =>
    editMove((next, index) => {
      const patch = next.frames[index].pose.bones;
      const id = $("moving").value;
      patch[id] ??= {};
      patch[id][key] = $(field).valueAsNumber;
    }),
  );
$("insert").onclick = run(() =>
  editMove((next) => {
    const at = $("time").valueAsNumber / 100;
    const index = next.frames.findIndex((f) => f.at > at);
    const pose = sampleAction(skin, $("clip").value, at);
    // Retain only changed attributes so image data stays on the base part.
    for (const part of skin.parts) {
      const attrs = pose.parts[part.id];
      for (const [key, val] of Object.entries(attrs))
        if (val === part.attrs[key]) delete attrs[key];
      if (!Object.keys(attrs).length) delete pose.parts[part.id];
    }
    next.frames.splice(index, 0, { at, pose });
    return index;
  }),
);
$("delete-frame").onclick = run(() =>
  editMove((next, index) => {
    next.frames.splice(index, 1);
    return index - 1;
  }),
);
$("apply").onclick = run(() => show(JSON.parse($("code").value), "Skin validated and applied."));
$("revert").onclick = () => {
  $("code").value = JSON.stringify(skin, null, 2);
  status("Draft discarded.");
};
$("copy").onclick = run(async () => {
  await navigator.clipboard.writeText(makeEditPrompt(skin, $("request").value));
  status("Prompt and skin copied.");
});
$("ask").onclick = run(async () => {
  const request = $("request").value.trim();
  if (!request) throw Error("Describe your change first.");
  const start = revision,
    original = $("code").value;
  $("ask").disabled = true;
  status("Waiting for your provider…");
  try {
    const response = await fetch("./api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ skin, request }),
    });
    if (!response.headers.get("content-type")?.includes("application/json"))
      throw Error("Start the local Studio server to use AI.");
    const result = await response.json();
    if (!response.ok) throw Error(result.error);
    if (start !== revision || original !== $("code").value)
      throw Error("Your edits changed. Request a fresh draft.");
    $("code").value = JSON.stringify(readSkin(result.skin), null, 2);
    status("Review the draft, then apply or discard.");
  } finally {
    $("ask").disabled = false;
  }
});
$("undo").onclick = () => {
  const previous = undo;
  undo = null;
  show(previous.skin, "Change undone.", false, previous.source);
};
const box = $("import-box");
$("import").onclick = () => {
  $("import-error").hidden = true;
  box.showModal();
};
$("close-import").onclick = () => box.close();
$("choose-file").onclick = () => $("file").click();
$("sprite-form").onsubmit = (event) => {
  event.preventDefault();
  $("sheet").click();
};
let loading = 0;
const fanPack = "pet-moves-102";
const picker = $("collection");
const syncPicker = () => {
  const value = !group ? "starters" : group === fan ? "fan" : "pack";
  picker.querySelector(`[value="${value}"]`).checked = true;
};
async function loadPack(file, selected) {
  const request = ++loading;
  const start = revision;
  const slug = typeof file === "string" ? file : "";
  status(slug === fanPack ? "Loading fan gallery…" : "Checking skin pack…");
  $("list").setAttribute("aria-busy", "true");
  try {
    const { readPack } = await import("./pack.js");
    const skins = slug === fanPack && fan ? fan.skins : await readPack(file);
    if (request !== loading) return;
    if (start !== revision) throw new Error("The selected pet changed. Open the pack again.");
    const first = skins.find((s) => s.id === selected) ?? skins[0];
    const next = { skins, slug, name: slug || file.name.replace(/\.zip$/i, "") };
    if (slug === fanPack) fan ??= next;
    show(
      first,
      slug === fanPack
        ? "Fan art · Character rights belong to their owners. Outside the MIT starter collection."
        : "Opened " + skins.length + " pets. Export JSON to keep your edits.",
      true,
      { id: first.id, pack: slug === fanPack ? fan : next },
    );
  } catch (error) {
    if (request === loading) throw error;
  } finally {
    if (request === loading) {
      $("list").removeAttribute("aria-busy");
      syncPicker();
      revealSelected();
    }
  }
}
for (const input of [$("file"), $("sheet")])
  input.onchange = run(async () => {
    const [file] = input.files;
    input.value = "";
    if (!file) return;
    const sheet = input.id === "sheet";
    try {
      if (!sheet && /\.zip$/i.test(file.name)) await loadPack(file);
      else {
        const grid = sheet
          ? {
              columns: $("columns").valueAsNumber,
              rows: $("rows").valueAsNumber,
              pixelated: $("pixelated").checked,
            }
          : undefined;
        const next = await importFile(file, grid);
        if (next.id === "my-upload" && !/\.json$/i.test(file.name)) {
          const slug = next.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "");
          if (slug) next.id = "pet-" + slug.slice(0, 60);
        }
        show(
          next,
          sheet
            ? "Sprite ready. Edit each frame’s sprite cell in Motion."
            : "Imported " + file.name,
          true,
          null,
        );
        if (sheet) selectTab("motion");
      }
      box.close();
    } catch (error) {
      $("import-error").textContent = error.message;
      $("import-error").hidden = false;
      throw error;
    }
  });
$("new").onclick = () => show(blankSkin(), "New character. Edit its joints in Body.", true, null);
$("export").onclick = () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(skin)], { type: "application/json" }));
  link.download = skin.id + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
function markSelected() {
  const list = $("list");
  const old = list.querySelector('[aria-pressed="true"]');
  const selected =
    source && source.pack === group && source.id === skin.id
      ? list.querySelector(`[value="${CSS.escape(skin.id)}"]`)
      : null;
  $("stage").style.setProperty("--paper", selected?.style.getPropertyValue("--paper") || papers[0]);
  if (old === selected) return;
  old?.setAttribute("aria-pressed", "false");
  selected?.setAttribute("aria-pressed", "true");
  if (selected?.hidden) {
    $("search").value = "";
    filterPets();
  }
  if (selected) tabStop(selected);
  revealSelected();
}
function revealSelected() {
  const list = $("list");
  const selected = list.querySelector('[aria-pressed="true"]');
  if (!selected || selected.hidden || list.hasAttribute("aria-busy")) return;
  const item = selected.getBoundingClientRect();
  const area = list.getBoundingClientRect();
  if (item.left < area.left || item.right > area.right)
    list.scrollLeft += item.left - area.left + (item.width - area.width) / 2;
  if (item.top < area.top || item.bottom > area.bottom)
    list.scrollTop += item.top - area.top + (item.height - area.height) / 2;
}
const mobile = matchMedia("(max-width: 840px)");
window.addEventListener("resize", revealSelected);
const papers = ["#ffd386", "#bdd4fd", "#c9e5c7", "#d0c3ef", "#ffbaab", "#9bded8"];
function listPets(next) {
  group = next;
  if (group && group !== fan) {
    pack = group;
    $("pack").hidden = false;
    $("pack").querySelector("input").disabled = false;
    $("pack").querySelector("span").textContent = `${pack.name} (${pack.skins.length})`;
  }
  syncPicker();
  const list = $("list");
  list.replaceChildren();
  for (const item of group?.skins ?? starters) {
    const button = document.createElement("button");
    button.value = item.id;
    const value = group ? item : makeStarter(item.id);
    button.setAttribute("aria-pressed", "false");
    button.dataset.search = [item.name, item.role, value.nature?.signature?.replaceAll("-", " ")]
      .join(" ")
      .toLowerCase();
    button.title = item.name;
    const preview = mountRig(button, value);
    const art = preview.element.cloneNode(true);
    preview.destroy();
    art.style.removeProperty("height");
    art.style.overflow = "hidden";
    button.style.setProperty("--paper", papers[list.childElementCount % papers.length]);
    button.tabIndex = -1;
    art.setAttribute("aria-hidden", "true");
    const name = document.createElement("span");
    name.textContent = item.name;
    button.append(art, name);
    button.onclick = () =>
      show(value, "Tap the pet or hover over a body part.", true, { id: item.id, pack: next });
    list.append(button);
  }
  $("search").value = "";
  filterPets();
  list.scrollTo(0, 0);
}
function tabStop(button) {
  const old = $("list").querySelector('[tabindex="0"]');
  if (old) old.tabIndex = -1;
  if (button) button.tabIndex = 0;
}
function filterPets() {
  const query = $("search").value.trim().toLowerCase();
  const matches = buttons($("list")).filter((b) => {
    b.hidden = !b.dataset.search.includes(query);
    return !b.hidden;
  });
  $("count").textContent = query ? `${matches.length} found` : "";
  $("list").classList.toggle("empty", !matches.length);
  $("prev").disabled = $("next").disabled = matches.length === 0;
  tabStop(matches.find((b) => b.getAttribute("aria-pressed") === "true") ?? matches[0]);
  if (!query) revealSelected();
}
$("search").oninput = filterPets;
function stepPet(direction, focused) {
  const results = buttons($("list")).filter((b) => !b.hidden);
  if (!results.length) return;
  const index = focused
    ? results.indexOf(focused)
    : results.findIndex((b) => b.getAttribute("aria-pressed") === "true");
  const start = index < 0 && direction < 0 ? 0 : index;
  const next = results[(start + direction + results.length) % results.length];
  if (!focused) return next.click();
  tabStop(next);
  next.focus();
}
$("list").onkeydown = (event) => {
  const row = mobile.matches ? 1 : 2;
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -row, ArrowDown: row }[event.key];
  if (!Number.isInteger(step) || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  stepPet(step, event.target);
};
$("prev").onclick = () => stepPet(-1);
$("next").onclick = () => stepPet(1);
picker.onchange = run(({ target }) => {
  if (target.value === "fan") return loadPack(fanPack);
  loading++;
  $("list").removeAttribute("aria-busy");
  const next = target.value === "pack" ? pack : undefined;
  if (group === next) {
    revealSelected();
    return status("Gallery unchanged.");
  }
  listPets(next);
  $("list").firstElementChild.click();
});
listPets();
$("share").onclick = run(async () => {
  const url = new URL(location.href);
  url.search = "";
  url.hash = (source.pack ? "pack=" + source.pack.slug + "&" : "") + "pet=" + skin.id;
  await navigator.clipboard.writeText(url.href);
  status("Link copied. Export JSON to share custom edits.");
});
function openLink() {
  const params = new URLSearchParams(location.hash.slice(1));
  const linked = params.get("pet");
  if (!skin || !params.has("pack")) {
    const starter = starters.find((s) => s.id === linked) ?? starters[0];
    show(makeStarter(starter.id), "Try the ★ move, then change it in Motion.", Boolean(skin), {
      id: starter.id,
    });
  }
  if (params.has("pack")) return loadPack(params.get("pack"), linked);
}
run(openLink)();
window.addEventListener("hashchange", run(openLink));
if (document.body.hasAttribute("data-gallery") && location.hash === "#motion") {
  run(() => {
    const json = sessionStorage.getItem("pet-studio-transfer");
    if (!json) return;
    show(JSON.parse(json), "Your gallery pet is ready to edit.", false, null);
    sessionStorage.removeItem("pet-studio-transfer");
    selectTab("motion");
  })();
}
