// Consumer checks for the public declarations. Runtime JS is checked by node:test.
import { bindPet, createPetState } from "../src/behavior.js";
import { removeJoint, spriteSkin } from "../src/editor.js";
import { makeSkin } from "../src/presets.js";
import type { usePet } from "../src/react.js";
import { mountRig } from "../src/rig.js";
import { readPose, readSkin } from "../src/skin.js";
import { createPetWorld, watchPlaces } from "../src/world.js";

const skin = readSkin(makeSkin());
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
readSkin(spriteSkin({ href: "/sheet.png", columns: 4, rows: 1 }));
removeJoint(skin, "right-arm");
pet.setBehavior({ idleMood: "proud" });
// @ts-expect-error Invalid phases must not reach consumers.
pet.setPhase("made-up");
// @ts-expect-error An action must be a string.
rig.command({ action: 123 });
