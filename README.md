# pet

A pet engine for the AI era. Bring your own art, SVG, sprite sheets and AI.

A brand-neutral pet library by [hkgonebad — Harikrishna Nair](https://github.com/hkgonebad). MIT.

Package: `@hkgonebad/pet`.

[Open Pet Studio](https://hkgonebad.github.io/pet/) · [Try the 102 fan pets](https://hkgonebad.github.io/pet/#pack=pet-moves-102) · [Try the Cheshire Cat](https://hkgonebad.github.io/pet/#pet=cheshire-cat)

Choose **Fan gallery (102)** in Studio to load the optional [fan pack](packs/README.md). These character drawings are separate from the MIT starter artwork. The ZIP is served on demand by Pages and excluded from npm.

![Pet Studio with the White Rabbit, character picker and personality sliders](screenshots/studio.png)

## Import a pack

Choose **Import → Choose file or ZIP**. Open a ZIP of exported skin JSON files. Use the collection picker to return to the starters. Files stay in this tab. Export edits before switching pets or closing Studio.

Use one unique skin ID per file. Embed images as PNG, JPEG or WebP data URLs. A standard stored or deflated ZIP can contain up to 128 skins, 1 MiB each, 16 MiB compressed and 32 MiB expanded. Studio rejects scripts, loose images, remote image links and encrypted archives. A failed import keeps your current pet.

For a public GitHub Pages demo, place an approved pack at `packs/my-pets.zip` in the Pages root. ZIPs are ignored by Git, so add only the approved file with `git add -f -- packs/my-pets.zip`. For a static build, put it in `dist/packs/` after building. Share `#pack=my-pets` or `#pack=my-pets&pet=pip` on the Studio URL. Anyone with the URL can download that ZIP. The default gallery loads no pack. The npm file list excludes packs, Studio and private notes.

To preview a pack locally, put it in `packs/` and open `/studio.html#pack=my-pets` with your pack name. The build only copies the listed fan pack. Other ZIPs remain ignored.

## Working now

- Validated behavior JSON for custom mood labels, event maps, hover rectangles, idle and tap rules. See behavior.example.json.
- Shared state engine: drag, body touch, repeat taps, weighted idle choices, cooldowns, energy, comfort, held moods, host events and chat phase priority.
- Right-click / Shift+F10 pet menu, plus a touch-friendly Menu button. Pause movement, toggle idle moves, choose actions and reset mood or position.
- React hook with saved preferences and visibility/reduced-motion handling; native browser wrapper.
- JSON-based 2D rig: parent/child joints, bounded movement, separate fingers, face features, outfits, expressions and clips.
- 56 starters across eight skeletons. Eight animal, story and machine starters sit alongside 12 humanoid roles in four palettes. The White Rabbit and Cheshire Cat use original drawings inspired by Lewis Carroll’s [1865 story](https://www.gutenberg.org/ebooks/11).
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

Open [Studio](http://127.0.0.1:4321/studio.html). Requires Node 24+. React 19 is an optional peer, used only by the React entry.

## Connect your own AI

![Pet Studio AI settings with provider, model, API key and connection test controls](screenshots/ai-settings.webp)

In the local studio, open **AI settings** and pick **OpenAI**, **Anthropic**, or **Custom endpoint**. Enter the model ID and an API key if your endpoint requires one. Click **Test connection**, then **Save provider**. Custom endpoints must stream one of the formats listed on the screen.

On Windows, the local server encrypts saved settings for the Windows account running Pet Studio. On macOS and Linux, set `PET_STUDIO_SECRET` in the server environment to enable encrypted saving. Generate it once with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and reuse it on restart. Without it, the screen offers **Save for this session**. **Remove saved provider** deletes the stored connection.

The encrypted file lives in `pet-studio/provider.enc` under `%LOCALAPPDATA%` on Windows or `${XDG_CONFIG_HOME:-~/.config}` on macOS and Linux. The Studio server owns this file. The npm engine has no database or storage setup.

For repeatable setup, copy `server.example.json` to a private file, enter your endpoint, API format and model, and set `PET_AI_CONFIG` to the file path. Set the key in the environment variable named in the config (usually `PET_API_KEY`). To load these variables from a local, untracked `.env` file, start with `node --env-file=.env demo/serve.js`. For deployments, supply them through your hosting platform's secret settings.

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

Use `@hkgonebad/pet/react` when your app already owns the pet UI. For a floating browser companion with its own controls, use `@hkgonebad/pet/companion/react` or `createBrowserPet` from `@hkgonebad/pet/companion/browser`.

For a quiet companion, pass `preferences: { movement: "dock", tips: false, firstVisit: false }` at setup. The host can call `controller.setContext({ ...context, phase: "blocked" })` when a task needs input. Set the phase to `running` or `ready` when work continues.

For the skin and behavior formats, see [skin types](src/skin.d.ts), [behavior types](src/settings.d.ts), and [example settings](behavior.example.json). The [skin-making skill](skills/make-pet-skin/SKILL.md) shows how to validate custom art.

Run `pet-mcp` from an installed package to start the stdio MCP server, or use `npm run mcp` from a source checkout. See [publishing](https://github.com/hkgonebad/pet/blob/main/.github/PUBLISHING.md) for the release workflow.
