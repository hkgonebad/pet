---
name: make-pet-skin
description: Create or edit a sprite or joint-based skin for the hkgonebad pet library, including face parts, outfits, actions, and host integration. Use for this web pet package, not ChatGPT Work pets.
---

# Make a pet skin

Keep the shared package responsible for behavior. Put the product's art, frame maps and action choices in its skin. Do not copy the behavior engine into the host project.

1. Locate the installed `@hkgonebad/pet` package or its source checkout. Read `docs/skin-format.md`, `src/skin.d.ts` and a generated starter from `makeSkin()`. Use the installed version's format.
2. Choose sprite art for a fixed pixel character, or a joint skin when separate hands, fingers, eyes, mouth, clothes or limbs need to move. A single bitmap has no separate bones. Human photo skins require separate transparent part images; use owned/approved references and record asset credits.
3. Inspect the host's real chat state and controls before integration. Preserve its messages, history, forms, auth, streaming, errors and keyboard focus. Reuse `usePet` or `createPetState`; connect explicit host events. Do not add hidden browsing/input tracking.
4. Start from the closest preset, then supply new art and a plain JSON skin. Keep parent bones before children and pivots at joints. Set sensible angle/travel limits. Include idle, wave, thinking, talking and the product's needed actions. Make face and outfit patches target real parts. Keep brand assets outside the generic package.
5. Run `readSkin` and `node tools/validate-skin.mjs path/to/skin.json`. Preview in the skin studio. Check the whole motion path, joint limits, image alignment, transparency, idle-to-busy changes, reduced motion, pause, touch, keyboard docking and cleanup.
6. Deliver the skin JSON/assets, credit manifest, host integration changes and exact checks. State unsupported behavior plainly. Do not claim physics, photorealism, voice inference, AGI or live provider support from a sprite or fixture test.

For AI-directed actions, provide the model only the current skin's allowed action/expression/outfit names and joint limits. Ask it for a JSON command accepted by `rig.command`. Validate the full command before applying it. Treat model output as data; never evaluate code. Host app/tool actions still need the host's normal permission checks.

## Reusable user prompt

Create a skin for @hkgonebad/pet for [PRODUCT]. Use [REFERENCE ASSETS / VISUAL STYLE]. The character should feel [TRAITS] through visible, scripted actions. Required interactions: [EVENTS]. Choose a sprite or joint rig based on the requested movement. Use the installed package's skin format, keep generic behavior in the package, preserve existing chat features, and provide a validated skin, assets, credit list, integration and visual checks. For a rig, make the requested hands, cheeks, eyes, smile, teeth, outfits and limbs separate editable parts. Do not invent unsupported controls or copy brand art into the neutral default pack.
