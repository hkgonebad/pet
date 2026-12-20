import { makeBody } from "../src/bodies.js";
import { saveMove } from "../src/editor.js";
import { createPet } from "../src/mount.js";

const $ = (id) => document.getElementById(id);
let skin = makeBody("robot");
skin.bones[0].max = 360;
skin.outfits = Object.fromEntries(
  [
    ["mint", "#71cfab"],
    ["berry", "#cf6989"],
  ].map(([id, fill]) => [
    id,
    { parts: { "body-shape": { fill }, "arm-left-shape": { fill }, "arm-right-shape": { fill } } },
  ]),
);
skin.parts.push({
  id: "heart",
  bone: "head",
  shape: "path",
  attrs: {
    d: "M20 -29 C8 -38 5 -25 20 -16 C35 -25 32 -38 20 -29Z",
    fill: "#ff688c",
    opacity: 0,
  },
});
function add(name, pose, duration = 950, end = {}) {
  skin = saveMove(skin, name, {
    duration,
    repeat: false,
    smooth: true,
    frames: [
      { at: 0, pose: {} },
      { at: 0.5, pose },
      { at: 1, pose: end },
    ],
  });
}
add("roll", { bones: { root: { rotate: 180, y: -14 } } }, 1050, {
  bones: { root: { rotate: 360 } },
});
add("wink", { parts: { "eye-left": { height: 1, y: -2 } }, bones: { head: { rotate: 9 } } });
add("heart", { parts: { heart: { opacity: 1 } }, bones: { head: { rotate: -8 } } });
add("cheer", {
  bones: { "arm-left": { rotate: 68 }, "arm-right": { rotate: -68 }, root: { y: -12 } },
});
add("surprise", { bones: { root: { y: -10 } }, parts: { mouth: { height: 6, width: 6, x: -3 } } });
const names = { default: "Denim", mint: "Mint", berry: "Berry" };
const pet = createPet(document.body, {
  skin,
  gestures: { name: "Tick", aliases: { "truck-mode": ["become a truck"] } },
  wardrobe: {
    default: { move: "turn" },
    mint: { move: "lift", peek: "wink" },
    berry: { move: "swish", peek: "look" },
  },
  storageKey: "pet-demo",
  menuItems: () => [{ label: "Hide Tick", run: () => pet.hide() }],
});
pet.observe([{ id: "desk", kind: "card", element: $("desk") }]);
const say = (text) => {
  $("result").textContent = text;
};
const play = (action) =>
  say(pet.gestures.play(action) ? "Playing " + action + "." : "Movement is paused or busy.");
document.querySelector("form").onsubmit = (event) => {
  event.preventDefault();
  const action = pet.gestures.match($("request").value);
  if (action) play(action);
  else say("No move matched. In an app this text goes to your chat.");
};
$("again").onclick = () =>
  say(pet.gestures.replay() ? "Playing again." : "Play a move first and check that motion is on.");
function button(parent, label, click) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.onclick = click;
  $(parent).append(b);
  return b;
}
for (const action of pet.gestures.actions())
  button("moves", action.replaceAll("-", " "), () => play(action));
for (const [name, label] of Object.entries(names))
  button("coats", label, () => pet.changeOutfit(name)).value = name;
button("coats", "Random coat", () => pet.changeOutfit());
$("restore").onclick = () => pet.show();
function sync() {
  $("restore").hidden = !pet.getState().hidden;
  for (const b of $("coats").children)
    if (b.value) b.setAttribute("aria-pressed", String(pet.getState().appearance === b.value));
}
pet.subscribe(sync);
sync();
