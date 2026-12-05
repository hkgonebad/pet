# Moves, moods and the pet menu

These are local rules for a 2D character. They do not make AI calls, read page text or model real feelings.

## Use the shared engine

```js
import { createPetState, mountRig, bindPetMenu } from "@hkgonebad/pet";

const pet = createPetState(["default"], skin.behavior);
const rig = mountRig(art, skin, { pet, interactive: true });
const removeMenu = bindPetMenu(handle, pet, {
  trigger: menuButton,
  actions: () => Object.keys(skin.actions).filter(name =>
    !["idle", "thinking", "talking"].includes(name)),
});
pet.start();
// On unmount: removeMenu(); rig.destroy(); pet.stop();
```

`bindPetMenu` needs a browser with the native Popover API. Right-click the handle, focus it and press Shift+F10, or use the optional visible trigger. Arrow keys, Home and End move through enabled items. Escape closes and returns focus. Clicking outside closes it. Tab closes and continues from the trigger. The menu stays inside the viewport and scrolls on small screens. Call its cleanup when removing the pet. Each menu uses its own ID and works inside a shadow root.

The native browser wrapper includes a Menu button. The React hook binds a menu to `data-pet-handle`; add a button with `data-pet-menu` for touch users. React saves the automatic-moves preference with the existing pet preferences. The separate `companion` SVG runtime keeps its existing Play panel.

## Make idle behavior personal

```json
{
  "idleMood": "proud",
  "idleAfterMs": 9000,
  "idleJitterMs": 4000,
  "actions": {
    "guard": { "mood": "proud", "durationMs": 1800, "energy": -8 },
    "rest": { "mood": "sleepy", "durationMs": 5000, "energy": 30, "comfort": 12, "holdMs": 2500 },
    "back-off": { "mood": "angry", "durationMs": 1400, "comfort": -20, "holdMs": 6000 }
  },
  "idleActions": [
    { "action": "guard", "weight": 4, "cooldownMs": 22000, "minEnergy": 25, "minComfort": 30 },
    { "action": "rest", "weight": 2, "cooldownMs": 16000, "maxEnergy": 55 }
  ]
}
```

This is a behavior fragment: merge it into a skin that defines these clips and the other referenced actions. Add expressions named `proud`, `sleepy` and `angry`. The skin validator rejects missing action references. The AI edit guide and MCP validator accept the same rules.

- Energy starts at 75 and comfort at 70. Action changes are clamped to 0–100. Active moves can spend energy; rests restore it. Low comfort can rule out social moves.
- The engine filters choices by needs and cooldown, then uses their weights. It avoids the last move when another eligible move exists. If no move is ready it waits for the next idle check.
- `idleJitterMs` adds a random delay. `idleAfterMs: 0` disables the idle timer. An empty `idleActions` keeps the old single `idleAction` behavior.
- `holdMs` keeps an action's mood after its movement ends. The rig uses the matching expression until it settles back to its base nature. Comfort recovers by up to ten points toward 70 after that hold. A manual face or pose still takes priority.
- A simple blink runs on visible ellipse eye parts. It does not reveal hidden eyes or add a human face to a droid.
- Hover does not interrupt a move or held mood. Repeated taps may interrupt and use the repeat-tap reaction. A landing cannot instantly cancel a throw reaction.
- Chat phases, pause, hiding, reduced motion, drag and page suspension stop local reactions. There is no background catch-up when the page returns.

## Controls and state

`pet.surprise()` chooses one eligible move and returns whether one started. `pet.setAuto(false)` stops random idle moves while keeping explicit play available. `pet.settle()` clears the current reaction and resets energy, comfort and tap count. Use `setPaused(true)` to stop all movement.

Snapshots include `auto`, `energy`, `comfort`, `mood`, `settling`, `source` and `reason`. `source` says what started the current move; `reason` remains during recovery. These values describe local rules, not a user's emotional state.

The gallery adds look-around, small-stretch, take-a-breather, back-off and settle-down clips to each fan example. Nature affects delay, weights, comfort needs and reactions. HK keeps its original art and chooses from its own existing moves. These move families are not a bespoke animation film for each character.

## Checks

Run `npm test`, `npm run check` and `npm run build`. The behavior tests cover needs, weighted choices, cooldowns, no-repeat, manual-only mode, held moods, busy state, invalid settings and timer cleanup. Gallery tests validate the new moves and expressions on all 102 characters. Browser checks cover desktop right-click, keyboard navigation, reaction recovery and the phone Menu button.
