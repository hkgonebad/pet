# Skin format version 1

The rig is a 2D joint tree rendered as SVG. It accepts JSON and has no script, HTML, raw SVG, shader or CSS injection point. Sprite parts use grid cells in this renderer; `usePet` also supports a host-owned frame map. A flat sprite cannot move an individual finger; use separate rig parts for that.

## Top-level fields

| Field | Meaning |
| --- | --- |
| version | Exactly 1 |
| id, name | Stable plain ID and readable name |
| credit | author, license, source; required even for your own artwork |
| width, height | Canvas size, 1–4096 |
| bones | 1–128 joints, parents before children |
| parts | 1–512 drawing pieces attached to bones |
| actions | Named clips; idle is required |
| expressions | Named face or joint pose patches |
| outfits | Named drawing/joint patches, such as coat and casual |
| behavior | Optional idle mood, action timing, tap/hover/event rules |
| nature | Optional mood, traits, signature action and source text |
| bodyRoles | Optional joint and eye names for automatic reactions |
| world | Optional gravity, bounce, friction, maxSpeed, throwSpeed, snapDistance |

Read with `readSkin(json)` from `@hkgonebad/pet/skin`. It returns a validated JSON copy. Use `node tools/validate-skin.mjs my-skin.json` before shipping. The 1 MB limit, ordered tree, allowlisted fields and angle limits are enforced. Keep provider keys out of skin JSON.

## Body roles

Set `bodyRoles.head` to the joint that should turn with the cursor. `root` and `torso` name central joints.
Use lists of joint IDs for `hands`, `feet` and `tail`. `eyes` is a list of ellipse part IDs used for gaze and blinking.
You can omit roles, and older skins keep their name-based reactions. An empty eyes list disables automatic eye motion.
The editor removes references when their joint or part is deleted.

## Every bone field

```json
{"id":"right-forearm","parent":"right-arm","x":0,"y":26,"min":-170,"max":170,"travel":0}
```

- `id`: unique name; letters first, then letters, numbers, dash or underscore, up to 64 characters. Reserved prototype names are rejected.
- `parent`: earlier bone ID, or null for a root.
- `x/y`: rest pivot relative to parent, in canvas units. The parent rotates its whole subtree.
- `min/max`: angle limits in degrees, containing zero. Positive rotation is clockwise.
- `travel`: maximum extra x/y shift, 0–512; defaults to zero. Root uses 30 so hopping does not break the canvas.

The 37-joint starter uses root → hips → left/right thigh → shin → foot, and root → torso → left/right arm → forearm → hand. Each hand has thumb, index, middle, ring and little finger with one tip joint each. Torso → neck → head completes the tree. Use any names for tails, ears, wings, robot claws or extra face joints. The library does not require a human skeleton.

- `scaleX/scaleY`: optional rest width/length, 0.1-4, inherited by children. Pose scales multiply these rest scales.

## Drawing and face parts

Each part is `{id, bone, shape, attrs}`. Supported shapes:

| Shape | Attributes |
| --- | --- |
| rect | x, y, width, height, rx |
| circle | cx, cy, r |
| ellipse | cx, cy, rx, ry |
| path | d (SVG path commands only) |
| image | href, x, y, width, height |
| sprite | href, x, y, width, height, columns, rows, frame, pixelated |

Shapes accept fill, stroke, stroke-width and opacity; image only accepts opacity besides its listed fields. Colors use hex, none or currentColor. Images use root-relative paths, HTTPS, or embedded PNG/JPEG/WebP base64 data URLs. Put assets on a host you trust; image requests go to the configured asset host. No SVG data URL, event handler, script, HTML or URL paint server is accepted.

Parts are painted in list order within a bone; child groups are painted above the parent's parts. Rear hair, wings or garments that must sit behind a whole limb should use an earlier sibling bone. Images should be transparent cutouts registered to that joint's pivot. Human photo skins need separately cut head, torso, upper/lower limbs and hands; a single full-body photo will move as one rigid part. The library cannot infer a skeleton or new viewpoints from a photo.

Starter face IDs: left/right-eye-white, left/right-eye, left/right-brow, left/right-cheek, nose, mouth, teeth, tongue, hair and hair-back. Resize eyes for blinks, shift pupil cx/cy for gaze, change the mouth path for a smile, and set teeth/tongue opacity for speech. Skin/hair/clothes colors live in part fills. You can add separate eyelids, lips, jaw or ears as extra parts/joints.

## Poses and clips

```json
{
  "bones": {"right-forearm":{"rotate":-50}, "right-index-tip":{"rotate":30}},
  "parts": {"left-cheek":{"opacity":0.9}, "teeth":{"opacity":1}}
}
```

Only known joints and parts can be changed. Joint shifts are relative to rest. Rotations outside min/max are rejected. Numeric values interpolate linearly; path strings and colors switch halfway between frames. For a smooth lip shape, provide more frames or separate lip joints. This renderer does not morph arbitrary SVG paths.

```json
{
  "duration":1600,
  "repeat":false,
  "frames":[
    {"at":0,"pose":{}},
    {"at":0.5,"pose":{"bones":{"right-arm":{"rotate":-140}}}},
    {"at":1,"pose":{}}
  ]
}
```

Duration is 100–60000 ms. Use 2–120 frames, strictly increasing at values from 0 to 1. Missing joints/properties use the rest pose at that frame. Skin has at most 128 actions, expressions and outfits each. Expressions and outfits are pose patches layered over an action; manual pose is last. Set an override to null to return control to actions.

## Commands and host events

```js
rig.command({action: "wave", expression: "smile", outfit: "casual"});
rig.command({pose: {bones: {"left-index-tip": {rotate: 45}}}});
rig.command({reset: true});
pet.event("task.done");
```

All command fields are validated before changes apply. Built-in state actions: wave, happy, dance, shy, look, rest. Skin clips can have any valid name and are playable through rig.command. A real thinking/talking phase takes priority. Paused, hidden, background, dragged and reduced-motion states stop animation. Expressions/outfit edits still work as static choices.

Host events: page.changed, chat.opened, chat.closed, chat.done, chat.error, task.started, task.done, task.error. Call these from actual events. The engine never reads page text, private inputs or browsing history. Hover head/body/feet gives shy/wave/dance. Repeated taps and 45 seconds idle have simple bounded reactions. Mood is a scripted label, not a psychological inference.

## Limits

This release has a 2D joint rig and sprite support. It does not contain inverse kinematics, gravity, collisions, a physics ragdoll, 3D models, Live2D mesh deformation, automatic photo rigging, voice/lip-sync inference or AGI. The 48 original starter presets share a rig; there are no licensed franchise character packs. Add those as separate packs with their own artwork permissions.

## Behavior JSON

See behavior.example.json. Pass it as the second argument to createPetState, or as usePet's behavior option. Pass updated behavior settings to the hook when they change. readBehavior from the settings entry validates it.

- actions extends the built-in action map with mood labels and durationMs (100–60000).
- events replaces the event map. Map any host event name to a known action.
- hover replaces the region-to-action map.
- regions replaces the hit areas: name and left/top/right/bottom are fractions of the art box, from 0 to 1. First matching rectangle wins. Use at most 32 areas.
- idleAfterMs is 0 to disable idle reactions, otherwise up to one day.
- idleAction, tapAction and repeatTapAction choose known actions.
- hoverDelayMs and repeatTapWindowMs are 100–60000 ms.
- repeatTapCount is 2–20.

If you add a custom action such as nod, supply that clip in the rig skin or a matching frame in the sprite skin. A rig falls back to idle when a clip is absent. Unknown event names are ignored; unknown explicit actions throw. Mood names describe scripted presentation, not inferred user emotions.


## Sprite frames

A sprite part crops a supplied sheet to one grid cell. `columns/rows` are integers 1-64; `frame` starts at zero and stays inside the grid. `width/height` set one cell's displayed size. Set `pixelated:1` for sharp pixel edges, `0` for smooth art. Animate only frame, x, y and opacity in sprite poses; change its image/grid in base settings. Frame numbers switch without interpolation. Use `spriteSkin` from the editor entry to build a first loop.

Skin JSON remains bounded to 1 MB, 128 joints, 512 drawing parts and 128 clips, with at most 120 frames per clip. These are safety limits, not a claim to support every possible animation. See [engine API](engine-api.md) for cutout and AI workflows.

See [moves, moods and menus](behavior.md) for weighted idle choices, needs, cooldowns and held expressions.
