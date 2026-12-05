# Build a pet from pieces

## Matching left and right shapes

Use `polygonPath(points, mirrorX)` for closed shapes such as boots, paws or armor plates. It mirrors every x coordinate around the part's local origin. Position each shape with its own joint; the helper does not change the joints, proportions or movement.

```js
import { polygonPath } from "@hkgonebad/pet";
const boot = [[-10, 0], [10, 0], [10, 24], [19, 28], [19, 35], [-11, 35]];
const right = polygonPath(boot);
const left = polygonPath(boot, true);
// Set each path part's attrs.d to left or right, and keep its own bone ID.
```

The helper accepts 3–256 points with finite coordinates from -4096 to 4096. It leaves the input unchanged. It builds straight closed outlines; it does not mirror arbitrary SVG curves or animate the limb. For a custom curved outline, mirror all control points as well as its endpoints. Flipping only the toe produces a crushed or crossed foot.

## Add and control joints

```js
import { makeSkin, mountRig, getControls, readCommand, addJoint } from "@hkgonebad/pet";
let skin = makeSkin("moon-pilot");
skin = addJoint(skin, "root", "extra-arm", "ellipse");
const rig = mountRig(document.querySelector("#pet"), skin, {interactive: true});
console.log(getControls(skin)); // Real joint names, limits, parts and moves.
rig.command(readCommand(skin, {
  pose: {bones: {
    "right-index-tip": {rotate: 35},
    "extra-arm": {rotate: 10, scaleX: 1.2, scaleY: 0.8}
  }}
}));
rig.command({pose: null}); // Return to the skin's animation.
// On unmount: rig.destroy();
```

Each bone supports rotation, X/Y movement and X/Y size. Parent motion carries its children. A pose may change any named bone and any allowed drawing attribute of a named part. Hand, finger, eye, ear, wing and tail are names supplied by the skin, not hard-coded body requirements. `getControls` reports actual controls; `readCommand` rejects unknown names, bad values and movement outside the skin's limits before anything changes. Each pose command replaces the previous manual pose; send all parts of the desired pose together.

Use `skin.actions[name]` for timed clips: duration in milliseconds, repeat, and frames at progress 0–1. Each frame holds the same pose data. Run `readSkin` after editing, then mount the new skin. `sampleAction(skin, name, progress)` gives the exact pose for tests or another renderer. `addJoint` and `removeJoint` update the tree; removing a parent removes its children and animation references too.

Limits: 128 bones, 512 parts, 128 actions, 120 frames per action, 1 MB skin JSON. Joint rotation/travel limits and allowed SVG attributes are validated. These bounds are intentional, not a promise of unlimited body types. Use separate images for separate bitmap limbs.

## Companion with a help panel

```tsx
import { Pet } from "@hkgonebad/pet/companion/react";
import "@hkgonebad/pet/companion/styles.css";
// mySkin implements PetSkin; keep its trusted drawing code in your product.
<Pet hostId="my-app" skin={mySkin} context={pageContext} topics={myHelp} />
```

The companion provides the existing movement and help-panel flow. It requires a skin and receives explicit host context. Supply `storagePrefix` to keep a product's saved settings. Supply `signalName` to `createPetHostBridge` for your own event name. The bridge reads visible overlay geometry only when the host creates it; it never reads page text or form values. AI runs only after the user submits a question. `suggest` and `proactiveAi` remain accepted for old callers but do not start background requests.

Small pieces are also public: `companion/heldMotion`, `companion/move`, `companion/peek`, `companion/pointerLook`, `companion/places`, `companion/approvedAnchors`. Their generated TypeScript declarations document the call shapes. The companion accepts JSON rig skins and trusted SVG skins. Use JSON rig skins for per-joint commands.

## MCP and AI

After installing the package, run `pet-mcp` (stdio), or configure your MCP client with:

```json
{"mcpServers":{"pet":{"command":"npx","args":["-y","--package","@hkgonebad/pet@0.3.0","pet-mcp"]}}}
```

The npx form is for after npm publication. Before release, point the client at `node` with the absolute installed `node_modules/@hkgonebad/pet/tools/mcp.mjs` path.

Tools: `pet_guide`, `list_pets`, `get_pet`, `get_controls`, `validate_pet`, `validate_command`, `sample_action`, `add_limb`, `remove_limb`, `build_image_pet`, `build_sprite_pet`, `pet_edit_prompt`.

These tools return data. They do not control a live page, call AI, download art or run app actions. The host validates and applies the chosen command. AI keys stay on the host server. Copy the installed `skills/make-pet-skin` folder to the skill folder supported by your AI client; do not run generated JavaScript from a model. Use `pet-validate skin.json` to check a saved skin.
