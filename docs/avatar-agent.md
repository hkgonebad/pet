# Build a skin with your AI tool

Use the bundled [make-pet-skin skill](../skills/make-pet-skin/SKILL.md). Copy its folder into your coding tool's skill directory, or attach SKILL.md as instructions. It asks the tool to locate the installed pet package and read the current format; it does not install an MCP server.

## Start from working code

```js
import { writeFile } from "node:fs/promises";
import { makeSkin } from "@hkgonebad/pet/presets";
await writeFile("my-skin.json", JSON.stringify(makeSkin("moon-pilot"), null, 2));
```

Then edit the JSON and run `node tools/validate-skin.mjs my-skin.json` from the package checkout. The [skin reference](skin-format.md) describes every joint and drawing field.

## Prompt: sprite art

Create an original full-body pixel character based on [approved references]. Produce a transparent sprite sheet with [columns] × [rows] equal cells. Keep the same body size, baseline, camera and character in every cell. Include idle, wave, thinking, talking, happy and shy poses plus each required outfit. No labels, shadows outside cells or extra characters. Deliver the grid size and frame map. Preserve all existing host chat behavior and use the package for movement/hover/settings.

## Prompt: joint art

Create an original [cartoon / human cutout] character skin for @hkgonebad/pet version 1. Use the attached starter JSON and docs. Supply head, neck, torso, upper/lower arms, hands, finger segments, hips, upper/lower legs and feet as separate parts where requested. Put pivots at natural joints. Add separate pupils, eyebrows, cheeks, lips/mouth, teeth and tongue if those need expression control. Align every part to the same coordinate system. Set angle/travel limits, face expressions, outfits and action clips. Validate and preview; do not claim a flat image is already rigged.

## Prompt: AI action director

You direct a visible web character. Choose only from this skin's provided actions, expressions and outfits. Return exactly one JSON object accepted by rig.command. You may set a pose only for listed bones/parts and inside their documented limits. No prose, scripts, HTML, external URLs or host-side tool calls. If the user asks for an unsupported action, return {"reset":true}. Current allowed controls: [insert names and bounds]. User request: [request].

The host must still parse and validate this response. Do not let AI output change provider endpoints, secrets, page DOM or external account state. Use the separate server adapter for model calls; do not put keys in skin JSON.

## Prompts do not create missing capabilities

The offline phrase helper recognizes a few action words. A hosted/custom model can map wider language to the same validated commands. Physics, collision solving, automatic photo rigging, 3D/Live2D and voice-driven lip sync are not implemented. Publish external famous-character packs only with their own art source and license information.
