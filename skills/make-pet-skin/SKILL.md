---
name: make-pet-skin
description: Create a custom web pet or avatar for @hkgonebad/pet. Use for sprite sheets, animated PNG or WebP grids, JSON skin packs, face layers, outfits, gestures, joint rigs and host integration. Excludes ChatGPT Work pets.
---

# Make a pet skin

Keep the shared package responsible for behavior. Put the product's art, frame maps and action choices in its skin. Do not copy the behavior engine into the host project.

1. Locate the installed `@hkgonebad/pet` package or its source checkout. Read `src/skin.d.ts`, `src/settings.d.ts` and a generated starter from `makeSkin()`. Use the installed version's format.
2. For sprite art, follow [Make a sprite](#make-a-sprite). For a joint skin, use separate transparent parts where hands, eyes, mouths or clothes need to move. A single photo has no separate bones. Use owned or approved references and record credits.
3. Inspect the host's real chat state and controls before integration. Preserve its messages, history, forms, auth, streaming, errors and keyboard focus. Reuse `usePet` or `createPetState`; connect explicit host events. Do not add hidden browsing/input tracking.
4. Start from the closest preset, then supply new art and a plain JSON skin. Keep parent bones before children and pivots at joints. Set sensible angle/travel limits. Include idle, wave, thinking, talking and the product's needed actions. Make face and outfit patches target real parts. Keep brand assets outside the generic package.
5. For custom moves use `save_move` with a clip and a fresh name, or `replace: true` to edit a named move. Use `add_effect` to place a spark, bolt or pulse on a joint at a frame, counting from zero. Set `smooth: true` for eased movement and `line` for optional plain dialogue of up to 140 characters. Use `set_signature` only if the user wants to change which move plays on task completion.
6. Run `readSkin` and `node tools/validate-skin.mjs path/to/skin.json`. Preview in the skin studio. Check the whole motion path, joint limits, image alignment, transparency, idle-to-busy changes, reduced motion, pause, touch, keyboard docking and cleanup.
7. Deliver the skin JSON, assets, credits, host integration and exact checks. State unsupported behavior plainly.

## Make a sprite

1. Ask for the poses and visual style if unknown. Draw original art or work from approved images. For a small first sheet, make eight 192 × 256 transparent cells on a 768 × 512 canvas. Keep one camera, one scale, matching shadows and a common foot line. Leave room for raised hands and hair. Keep each pose fully dressed. Export a still transparent PNG or WebP grid with no labels, borders, gutters or watermarks.
2. Number cells across each row from zero. Plan 0 neutral, 1 blink, 2 arm raised, 3 wave, 4 thinking, 5 mouth open, 6 smile and 7 wink. Check the actual cells before assigning numbers. Play a repeated frame to hold a pose. Use a separate face layer for blinking, glancing, talking and smiling across outfits. Give each body pose an eye anchor if the head moves. Keep the face outside clothing patches. Never invent frames or infer unseen poses from a single photo.
3. In Studio choose **Import**, enter columns and rows and choose **Choose sprite sheet**. Turn on sharp edges only for pixel art. In **Motion**, edit the loop, copy it to a new move, set each keyframe’s **Sprite cell**, length and repeat, then export JSON. For the API, pass the same map to `spriteSkin`, MCP `build_sprite_pet` or local `/api/pet` with `operation: "sprite"` and the map in `options`.

```js
import { readSkin, spriteSkin } from "@hkgonebad/pet";

const skin = spriteSkin({
  name: "Pip", href: "/art/poses.webp", columns: 4, rows: 2,
  width: 192, height: 256, pixelated: false,
  extraSheets: [{ href: "/art/coats.webp", columns: 4, rows: 2 }],
  moves: {
    idle: { frames: [0, 0, 0, 0, 1, 0], duration: 1800 },
    wave: [0, 2, 3, 2, 3, 0], thinking: 4, talking: [0, 5],
    happy: 6, wink: [0, 7, 0],
    "coat-on": { sheet: 1, frames: [0, 1, 2], duration: 450 },
    "coat-peek": { sheet: 1, frames: [3] }
  }
});
skin.id = "pip";
skin.outfits.coat = skin.actions["coat-on"].frames.at(-1).pose;
readSkin(skin);
```

4. Each move uses one sheet. The first sheet is 0 and extra sheets start at 1. Restart frame numbers at zero for each sheet. A move accepts 1–119 cells. Set width and height to the display size of one cell. Set real credits and a unique ID. Use `saveMove` to layer body or face motion on a clip. An outfit patch overrides any fields it sets. For a fixed coat cell, animate the root and a separate face, or supply a matching dressed clip. Check every move while wearing every look.
5. For a clothes change, pass `wardrobe: { coat: { move: "lift", useSheet: true, start: "coat-on", peek: "coat-peek" } }` to `createPet`. Map walk, hide and cover the same way. Use `useSheet` for complete dressed poses that replace the regular outfit during the change. Leave it off for joint gestures. Test `await pet.changeOutfit("coat")`, an interruption and reduced motion. Only use host-declared places.
6. For a portable ZIP, embed PNG, JPEG or WebP images as data URLs in each exported skin. Keep each image URL under 900,000 characters and each skin under 1 MiB. For large grids, use app-hosted paths in a standalone skin instead. Validate, then open the ZIP in Studio and test the first and last pet.

Use `list_pets` and `get_pet` to start with a suitable skeleton. Map head, hands, feet, tail and eyes in `bodyRoles` where present. Give each skin a signature move and set its seven personality traits from 0 to 100. Keep memory off unless the host asks to remember interactions. Check the result with `validate_pet` before sharing it.

For AI-directed actions, provide the model only the current skin's allowed action/expression/outfit names and joint limits. Ask it for a JSON command accepted by `rig.command`. Validate the full command before applying it. Treat model output as data; never evaluate code. Host app/tool actions still need the host's normal permission checks.

## Reusable user prompt

Create a skin for @hkgonebad/pet for [PRODUCT]. Use [REFERENCE ASSETS / VISUAL STYLE]. The character should feel [TRAITS] through visible, scripted actions. Required interactions: [EVENTS]. Choose a sprite or joint rig based on the requested movement. Use the installed package's skin format, keep generic behavior in the package, preserve existing chat features, and provide a validated skin, assets, credit list, integration and visual checks. For a rig, make the requested hands, cheeks, eyes, smile, teeth, outfits and limbs separate editable parts. Do not invent unsupported controls or copy brand art into the neutral default pack.
