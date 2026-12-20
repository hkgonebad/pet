// Consumer checks for the public declarations. Runtime JS is checked by node:test.
import { bindPet, createPetState } from "../src/behavior.js";
import { removeJoint, spriteSkin } from "../src/editor.js";
import { createPet, makeStarter, saveMove, setSignature } from "../src/index.js";
import type { useInlinePet } from "../src/inline.js";
import { makeSkin } from "../src/presets.js";
import type { usePet } from "../src/react.js";
import { mountRig } from "../src/rig.js";
import { readPose, readSkin } from "../src/skin.js";
import { createPetWorld, watchPlaces } from "../src/world.js";

const skin = readSkin(makeSkin());
setSignature(saveMove(skin, "hello", skin.actions.wave), "hello");
const pet = createPetState(["coat", "casual"]);
const target = document.createElement("div");
const rig = mountRig(target, skin, {
  pet,
  interactive: true,
  onPoint: ({ part }) => part.toUpperCase(),
});
rig.command({ pose: readPose(skin, { bones: { head: { rotate: 5 } } }) });
const unbind: () => void = bindPet(target, document.createElement("button"), target, pet);
unbind();
const hook: ReturnType<typeof usePet>["state"] = pet.getSnapshot();
const inline: ReturnType<typeof useInlinePet> = { pet, state: hook };
inline.pet.event("chat.done");
const phase: "idle" | "thinking" | "talking" = hook.phase;
pet.setPhase(phase);
const world = createPetWorld(pet, {
  getBody: () => target.getBoundingClientRect(),
  getViewport: () => ({ width: 800, height: 600 }),
  rules: { bounce: 0.3 },
});
world.setBusy(true, "dialog");
bindPet(target, target, target, pet, { world });
watchPlaces(world, [{ id: "card", kind: "card", element: target }]);
readSkin(
  spriteSkin({
    href: "/sheet.png",
    columns: 4,
    rows: 1,
    extraSheets: [{ href: "/walk.webp", columns: 2, rows: 1 }],
    moves: {
      idle: 0,
      wave: [1, 2, 1],
      walk: { sheet: 1, frames: [0, 1], duration: 500, repeat: true },
    },
  }),
);
removeJoint(skin, "right-arm");
pet.setBehavior({ idleMood: "proud", feelingChanges: { "task.error": { energy: -2 } } });
pet.feel("task.error");
// @ts-expect-error Invalid phases must not reach consumers.
pet.setPhase("made-up");
// @ts-expect-error An action must be a string.
rig.command({ action: 123 });

const mounted = createPet(target, {
  skin: makeStarter("bird"),
  insets: () => ({ top: 50 }),
  gestures: { name: "Pip" },
  wardrobe: { default: { move: "turn", walk: "walk" } },
  menuItems: () => [{ label: "Help", run: () => {} }],
  behavior: { personality: { confidence: 90 } },
});
const action = mounted.gestures.match("please wave");
if (action) mounted.gestures.play(action);
mounted.changeOutfit("default").then(Boolean);
mounted.cancelChange();
mounted.getCapabilities().bones.map((bone) => bone.id);
mounted.getState().feelings.trust.toFixed();
mounted.command({ action: "wave", duration: 1000 });
mounted.observe([{ element: target, kind: "form", id: "compose" }])();
mounted.destroy();
