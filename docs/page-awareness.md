# Page awareness and throwing

The host tells the pet where it may rest and which areas to avoid. The engine does not scrape the page, read form values or make background AI requests. This is a local behavior system, not AGI.

```js
import { createPetWorld, watchPlaces } from "@hkgonebad/pet/world";
import { bindPet } from "@hkgonebad/pet/behavior";

const world = createPetWorld(pet, {
  getBody: () => shell.getBoundingClientRect(),
  getViewport: () => ({width: document.documentElement.clientWidth, height: innerHeight}),
  rules: skin.world,
  onChange: ({motion, place}) => console.log(motion, place),
});
const stopPlaces = watchPlaces(world, [
  {id:"help-card", kind:"card", element:helpCard},
  {id:"checkout", kind:"form", element:checkoutForm},
]);
const unbind = bindPet(shell, handle, art, pet, {world});
// On route change/unmount: unbind(); stopPlaces(); world.destroy();
```

As with plain dragging, your render code must apply `pet.getSnapshot().position` to the shell using fixed viewport coordinates. Supply a body rectangle that includes visible limbs; the engine cannot infer painted pixels outside the host's bounds.

Only the supplied elements are measured. `watchPlaces` refreshes on scroll and resize, watches element size, and shares whether focus is inside a declared form. It does not read names, labels, values, text, passwords or screen contents. Rebind entries when the host replaces them or changes routes. Call `world.setBusy(true, "dialog-id")` while a host dialog is open and `false` with that same ID after it closes. Each reason is tracked separately, so closing one dialog or leaving a form does not clear another active pause. The form watcher owns the `form` reason. Omit a reason to use `host`.

For full host control, call `world.setPlaces([{id,kind,rect:{x,y,width,height}}])` instead of watching DOM elements. `card` is a landing surface at its top edge. `form` and `obstacle` stop flight on contact. Slow drops near a card perch on its edge. A fast release uses recent pointer samples, gravity, drag, viewport bounce and small physics steps. Changing places, resizing, pausing, hiding, reduced motion, non-idle chat or host busy state stops travel.

| Skin world setting | Default | Range |
| --- | --- | --- |
| gravity | 1400 | 0-5000 pixels/s² |
| bounce | 0.25 | 0-0.85 |
| friction | 4 | 0.1-20 |
| maxSpeed | 2200 | 100-5000 pixels/s |
| throwSpeed | 250 | 0-2000 pixels/s threshold |
| snapDistance | 48 | 0-150 pixels |

Map `world.card`, `world.form`, `world.drop`, `world.throw`, and `world.land` in skin `behavior.events` to any existing move. Hosts can also send task, chat and page events through `pet.event`.

## Body and cursor awareness

Opt in on the visible rig:

```js
const rig = mountRig(target, skin, {
  pet,
  interactive: true,
  onPoint: ({ part, bone, zone, near }) => {
    // Optional UI feedback. Never send pointer updates to an AI provider.
  },
});
```

This reads pointer coordinates and the pet's own SVG shapes. SVG hit testing follows each shape through joint rotation, resizing and dragging. It does not read page text. Eyes follow the cursor within a small range, heads turn, hands respond, feet turn and ears twitch. Angry, rude and proud pets use smaller head turns and pull a touched hand back; playful pets open their hand toward it. A pointer farther than 220 CSS pixels from the pet fades its attention back to rest.

Use clear part and joint names such as `head`, `left-eye`, `left-hand`, `right-foot`, `ear-left` and `tail`. Ellipse eye and pupil parts can track directly. A single PNG still has one hit area; it cannot detect a painted hand inside the image. Supply separate image parts or a rig for that. Mechanical fixed eyes use head turns. No body part is invented if it is missing.

`bindPet` uses these actual SVG zones for configured hover actions; legacy flat art can still use normalized rectangles. The renderer keeps pointer motion within joint limits. Pause, reduced motion, dragging, suspension and hidden pages stop tracking; real thinking/talking takes priority. Touch uses tap/drag and the same action buttons. `rig.destroy()` removes its pointer listeners. These are local rules, not AGI.
