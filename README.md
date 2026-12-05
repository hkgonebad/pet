# pet

A pet engine for the AI era. Bring your own art, SVG, sprite sheets and AI.

A brand-neutral pet library by [hkgonebad — Harikrishna Nair](https://github.com/hkgonebad). MIT.

Package: `@hkgonebad/pet`.

## Working now

- Validated behavior JSON for custom mood labels, event maps, hover rectangles, idle and tap rules. See behavior.example.json.
- Shared state engine: drag, body touch, repeat taps, weighted idle choices, cooldowns, energy, comfort, held moods, host events and chat phase priority.
- Right-click / Shift+F10 pet menu, plus a touch-friendly Menu button. Pause movement, toggle idle moves, choose actions and reset mood or position.
- React hook with saved preferences and visibility/reduced-motion handling; native browser wrapper.
- JSON-based 2D rig: parent/child joints, bounded movement, separate fingers, face features, outfits, expressions and clips.
- 48 original starter presets: 12 head styles × four palettes, all on a 37-joint rig.
- Skin editing tools for joints, outfits, image cutouts, sprite sheets and JSON.
- Shared image/sprite/body editing API, local HTTP routes and 12 MCP tools.
- BYOK text editing returns validated drafts for review; copy a full edit prompt for an AI app.
- Opt-in body-aware SVG hits, nearby cursor gaze and nature-based hand/head/foot reactions.
- Opt-in page places, card-edge landing, throw motion and form-focus pause.
- Validated action commands and a small offline phrase helper.
- AI skin-making skill, code examples, prompts and a standalone validator.
- Server-only text adapters for Chat Completions, Messages, Responses and custom SSE shapes; fixture-tested, not live-provider verified.
- No provider key or network call is needed to render or animate a pet.

From a source checkout:

```sh
npm ci
npm test
npm run demo
```

Open http://127.0.0.1:4321. Requires Node 24+. React 19 is an optional peer, used only by the React entry.

## Quick start

Install from npm after the release is live.

```sh
npm install @hkgonebad/pet
```

Mount on a page and send a real event from your app.

```js
import { createPet } from "@hkgonebad/pet";

const pet = createPet(document.body);
pet.event("task.done");
// Call pet.destroy() when the host goes away.
```

Pass `{ skin: mySkin }` to use your own JSON. Change it with `pet.setSkin(mySkin)`.
Use `pet.command({ action: "wave" })` and `pet.command({ pose: { bones: { head: { rotate: 10 } } } })` for named clips and joints in your skin.
Supply your approved rectangles through `pet.setPlaces(places)` if the pet should react to nearby cards or forms.

For React, render `<Pet />` from `@hkgonebad/pet/react`. Pass `skin` and `onReady` for a custom character and controller access.
In HTML, Vue, Svelte and other browser projects, use the same `createPet` function or register the custom element once.

```js
import { definePetElement } from "@hkgonebad/pet/element";
definePetElement();
```

```html
<web-pet side="left"></web-pet>
```

Use a bundler for bare package imports, or self-host the browser modules and use relative imports as shown in [the HTML example](https://github.com/hkgonebad/pet/blob/main/demo/embed.html).
Use browser entry points on the client. Native apps need a renderer for their platform.

## Advanced React integration

```tsx
"use client";
import { usePet } from "@hkgonebad/pet/react";
import "@hkgonebad/pet/motion.css";
const appearances = ["coat", "casual"]; // Keep this array stable.
export function Companion({openChat, phase = "idle"}) {
  const {pet, state, shellRef} = usePet({appearances, storageKey: "my-pet", phase});
  return <div ref={shellRef} style={{position:"fixed",
    ...(state.position ? {left:state.position.x, top:state.position.y} : {bottom:16, [state.side]:16})}}
    data-pet-motion={!state.paused && !state.hidden && !state.reducedMotion && !state.suspended && !state.dragging}
    data-pet-action={state.action ?? ""} data-pet-phase={state.phase}>
    <button data-pet-handle onClick={openChat} aria-label="Open chat">
      <span data-pet-art>{/* Your sprite or rig here */}</span>
    </button>
    <button onClick={() => pet.dock(state.side === "right" ? "left" : "right")}>Move pet</button>
  </div>;
}
```

The host owns chat, authentication, history, forms, AI requests and tool approval. Keep those working. Pass thinking/talking/idle from the real chat stream; pass suspended while your chat panel is open. The shared hook binds the existing data-pet-handle and data-pet-art nodes. Use menu buttons for all actions so touch and keyboard users can reach them.

## Joint rig

```js
import { createPetState } from "@hkgonebad/pet/behavior";
import { mountRig } from "@hkgonebad/pet/rig";
import { makeSkin } from "@hkgonebad/pet/presets";
const pet = createPetState(["coat", "casual"]);
pet.start();
const rig = mountRig(document.querySelector("#avatar"), makeSkin("moon-pilot"), {pet});
pet.act("wave");
rig.command({expression:"smile", pose:{bones:{"right-index-tip":{rotate:45}}}});
// On unmount:
rig.destroy();
pet.stop();
```

In React, call mountRig inside an effect on a ref and return rig.destroy as cleanup. Do not use the whole-sprite motion CSS on a rig unless you want both kinds of movement.

## Integrate your own character

The package supplies the engine, neutral presets and optional app adapters. Each host provides its own character art, app events, UI content and AI access. See [third-party notices](THIRD_PARTY_NOTICES.md) for attribution.

For the skin and behavior formats, see [skin types](src/skin.d.ts), [behavior types](src/settings.d.ts), and [example settings](behavior.example.json). The [skin-making skill](skills/make-pet-skin/SKILL.md) shows how to validate custom art.

Run `pet-mcp` from an installed package to start the stdio MCP server, or use `npm run mcp` from a source checkout. See [publishing](https://github.com/hkgonebad/pet/blob/main/.github/PUBLISHING.md) for the release workflow.
