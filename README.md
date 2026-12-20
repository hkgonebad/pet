# pet

A pet engine for the AI era. Bring your own art, SVG, sprite sheets and AI.

A brand-neutral pet library by [hkgonebad — Harikrishna Nair](https://github.com/hkgonebad). MIT.

Package: `@hkgonebad/pet`.

[Open Pet Studio](https://hkgonebad.github.io/pet/) · [Try the 102 fan pets](https://hkgonebad.github.io/pet/#pack=pet-moves-102) · [Try the Cheshire Cat](https://hkgonebad.github.io/pet/#pet=cheshire-cat)

Studio opens with 56 **Starters**. Choose **Fan gallery** to load the 102 pets in the optional [fan pack](packs/README.md). These drawings are separate from the MIT starter artwork. GitHub Pages serves the ZIP on demand. The npm package excludes it.

Search by name or signature move. Use the arrows beside the pet to try each match. With the keyboard, Tab to the gallery, move between characters with the arrow keys and press Enter to select one. Undo restores the previous pet and its collection.

![Pet Studio with the White Rabbit, character picker and personality sliders](screenshots/studio.png)

## Working now

- Validated behavior JSON for custom mood labels, event maps, hover rectangles, idle and tap rules. See behavior.example.json.
- Shared state engine: drag, body touch, repeat taps, weighted idle choices, cooldowns, energy, comfort, held moods, host events and chat phase priority.
- Right-click / Shift+F10 pet menu, plus a touch-friendly Menu button. Pause movement, toggle idle moves, choose actions and reset mood or position.
- React hook with saved preferences and visibility/reduced-motion handling; native browser wrapper.
- JSON-based 2D rig: parent/child joints, bounded movement, separate fingers, face features, outfits, expressions and clips.
- 56 starters across eight skeletons. Eight animal, story and machine starters sit alongside 12 humanoid roles in four palettes. The White Rabbit and Cheshire Cat use original drawings inspired by Lewis Carroll’s [1865 story](https://www.gutenberg.org/ebooks/11).
- Skin editing tools for joints, outfits, image cutouts, sprite sheets and JSON.
- Shared image/sprite/body editing API, local HTTP routes and 15 MCP tools.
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

Open [Pet Studio](http://127.0.0.1:4321/studio.html). Choose a character or import a PNG, JPEG, WebP, simple SVG or skin JSON. Edit its traits, joints, colors and motion. **Export JSON** saves a copy you can use in your app. A flat image starts with one body joint. Add joints or use art with separate parts for independent movement.

Use Node 24 or later. React is optional. Run `npm run test:browser` with Chrome installed to check the browser and Studio. The static build includes the editor. AI settings and provider requests need the local Studio server.

## Import a pack

Choose **Import → Choose file or ZIP**. Open a ZIP of exported skin JSON files. Use the collection picker to return to the starters. Files stay in this tab. Export edits before switching pets or closing Studio.

Use one unique skin ID per file. Embed images as PNG, JPEG or WebP data URLs. A standard stored or deflated ZIP can contain up to 128 skins, 1 MiB each, 16 MiB compressed and 32 MiB expanded. Studio rejects scripts, loose images, remote image links and encrypted archives. A failed import keeps your current pet.

For a public GitHub Pages demo, place an approved pack at `packs/my-pets.zip` in the Pages root. ZIPs are ignored by Git, so add only the approved file with `git add -f -- packs/my-pets.zip`. For a static build, put it in `dist/packs/` after building. Share `#pack=my-pets` or `#pack=my-pets&pet=pip` on the Studio URL. Anyone with the URL can download that ZIP. The default gallery loads no pack. The npm file list excludes packs, Studio and private notes.

To preview a pack locally, put it in `packs/` and open `/studio.html#pack=my-pets` with your pack name. The build only copies the listed fan pack. Other ZIPs remain ignored.

## Create a sprite

In **Import**, set the grid columns and rows, then choose **Choose sprite sheet**. Use a transparent PNG or WebP with equal cells. **Motion → Sprite cell** changes the pose at the selected frame. Cell numbers start at zero. See the [sprite recipe](skills/make-pet-skin/SKILL.md#make-a-sprite) for an eight-pose layout, named moves, separate sheets and MCP.

## Try moves and outfits

Open the [moves and outfits demo](https://hkgonebad.github.io/pet/closet.html) or [run it locally](http://127.0.0.1:4321/closet.html) with `npm run demo`. Drag the robot near the card, ask for a barrel roll and pick a coat. The [example](demo/closet.js) builds clips with `saveMove` and uses one pet for the menu and local commands.

```js
const pet = createPet(document.body, {
  skin, storageKey: "my-pet", insets: () => ({ top: 56 }),
  gestures: { name: "Pip", aliases: { wave: ["say hi"] } },
  wardrobe: { mint: { move: "lift", peek: "wink" }, berry: { move: "swish" } },
  menuItems: () => [{ label: "Hide", run: () => pet.hide() }],
  onMenuChange: open => console.log("Menu open", open)
});
const stop = pet.observe([{ id: "card", kind: "card", element: card, reaction: "inspect" }]);
const action = pet.gestures.match(text);
if (action) pet.gestures.play(action);
else sendToChat(text);
// On teardown call stop() and pet.destroy().
```

- Use aliases for moves the skin has. `pet.gestures.replay()` repeats the last successful gesture locally. Clear history with `pet.gestures.clear()` on a new conversation. A matched move can be blocked while busy. Only unmatched text goes to chat. Use `createGestures(controller)` with a browser companion or the React companion's controller.
- Call `await pet.changeOutfit("mint")` for a named outfit or omit the name to choose a different one. Create poses in `skin.outfits`. Optional tracks name existing clips for walk, start, hide, cover and peek. A missing clip uses the current pose. Styles are turn, lift and swish. The swap happens under cover. Reduced motion switches instantly. Call `pet.cancelChange()` when replacing a route. Use `pet.setBusy(true, "chat")` while chat should block play, then clear the same reason. Use `pet.setPhase("thinking")`, `"talking"` and `"idle"` for live chat animation.
- Declare cards, forms, images, sidebars or footers with `observe`. Pet reads bounds only. Use `reaction: "wave"` or `"inspect"` for pointer entry and drops. A form pauses play while focused. Set insets in pixels to reserve a header or safe area. An optional storage key keeps preferences locally and position in the tab. Provide an external `pet.show()` control if users can hide the launcher.
- React `Pet` accepts these mount options. Use `onReady` for the controller. A custom host can pass `items` and `onOpenChange` to `bindPetMenu`. Each host item supplies a label, a run function and an optional disabled flag. Use `--pet-menu-bg` and `--pet-menu-text` for colors. Host controls work with movement paused.

Keep one launcher for quick chat and full chat. Share the draft, conversation and stream state. Keep the panel height stable, preserve scroll while reading and show errors and Stop. Replay is separate from Retry. An inline replay can use the same validated skin. Ask before recording voice, let the user edit the transcript and play audio only on request. For forms, offer one field at a time and leave submission to the user. Use only relevant public items for suggestions. Chat, audio and submission stay in the host.

## Create a move

1. Open **Motion**, name your move and choose **New** for a blank move or **Copy** to start from the selected move.
2. Pick a joint on the pet. Set an angle, size or position at the middle frame. To shift a joint, give it some travel in **Body** first.
3. Drag the timeline to a new point and choose **Add frame**. Use **Play** to preview it. Adjust the length or loop the move.
4. Pick a joint and a frame, choose **Spark**, **Bolt** or **Pulse** and click **Add effect**. Move the effect like a joint. Use **Part visibility** to fade a drawing in or out at each frame. **Smooth timing** eases into each pose. Leave it off for even speed. Add a line in **Dialogue** to show text while the move plays.
5. Choose **Make signature** to play it when a task finishes. **Export JSON** saves the complete skin. **Import** opens it again in Studio. **Copy starter link** shares only the unedited public starter.

For GitHub Pages, use **main / (root)**. Keep `index.html` and `_config.yml` at the root so Pages serves Studio and skips the README examples. The static Studio runs without sign-in. It offers **Copy AI prompt**. This copies the full skin, including any embedded images, so review it before sharing. Keep private art outside your public repo and share only files you have rights to distribute.

## Connect your own AI

![Pet Studio AI settings with provider, model, API key and connection test controls](screenshots/ai-settings.webp)

In the local studio, open **AI settings** and pick **OpenAI**, **Anthropic**, or **Custom endpoint**. Enter the model ID and an API key if your endpoint requires one. Click **Test connection**, then **Save provider**. Custom endpoints must stream one of the formats listed on the screen.

On Windows, the local server encrypts saved settings for the Windows account running Pet Studio. On macOS and Linux, set `PET_STUDIO_SECRET` in the server environment to enable encrypted saving. Generate it once with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and reuse it on restart. Without it, the screen offers **Save for this session**. **Remove saved provider** deletes the stored connection.

The encrypted file lives in `pet-studio/provider.enc` under `%LOCALAPPDATA%` on Windows or `${XDG_CONFIG_HOME:-~/.config}` on macOS and Linux. The Studio server owns this file. The npm engine has no database or storage setup.

For repeatable setup, copy `server.example.json` to a private file, enter your endpoint, API format and model, and set `PET_AI_CONFIG` to the file path. Set the key in the environment variable named in the config (usually `PET_API_KEY`). To load these variables from a local, untracked `.env` file, start with `node --env-file=.env demo/serve.js`. For deployments, supply them through your hosting platform's secret settings.

## Quick start

The examples below use `@hkgonebad/pet` 0.4.1.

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
Both browser controllers share the same JSON skin controls. Use `getCapabilities()` for the current bones, limits, drawing parts and moves. A custom SVG renderer controls its own artwork.

```js
import { createPet, makeStarter } from "@hkgonebad/pet";

const pet = createPet(document.body, {
  skin: makeStarter("bird"),
  behavior: { personality: { confidence: 80, curiosity: 90 } },
});
pet.command({ action: "wave", duration: 1200 });
console.log(pet.getState().feelings, pet.getAvailableActions());

// Supply only elements your app approves. A new list replaces the previous one.
const previewCard = document.querySelector("#preview");
const editForm = document.querySelector("#editor");
const stop = pet.observe([
  { id: "preview", kind: "card", element: previewCard, reaction: "wave" },
  { id: "editor", kind: "form", element: editForm },
]);
// Call stop() on route changes and pet.destroy() on unmount.
```

Use `setPlaces()` for plain rectangles or `observe()` for live elements. `getEnvironment()` returns a copy of visible place data. Pet checks geometry and form focus only. The companion shows a host action only if the host registers a handler and the current page includes its ID in `actionIds`. A click runs the handler. AI answers never run actions.

Traits use whole numbers from 0 to 100. Curiosity, playfulness and trust affect idle choices. Repeated taps can make a starter narrow its eyes or frown. Confidence affects hover timing. Friendliness affects trust. Patience, ego and sensitivity affect annoyance after repeated taps. Feelings stay on the device.

Use `behavior.feelingChanges` to set how a specific event, tap or repeat tap changes energy, comfort, trust, annoyance or boredom. Each value is a whole number from -100 to 100. It replaces the normal change for that field. The result stays between 0 and 100.

```js
import { createPet, makeStarter } from "@hkgonebad/pet";

const pet = createPet(document.body, {
  skin: makeStarter("bird"),
  behavior: { feelingChanges: { "task.error": { energy: -5, comfort: -8, trust: 2 } } },
});
pet.feel("task.error"); // Update the meters without playing a move.
```

Use `pet.event("task.error")` instead to run an existing mapped action with the same rules. Calling both applies the changes twice. `feel` works with reduced motion. It returns false for an unknown rule or while the pet is paused, hidden, suspended, busy, being dragged or stopped.

Interaction memory is off by default. Set `behavior.memory` to `{ rememberInteractions: true, forgetAfterMinutes: 15 }` for up to 64 recent reaction names in memory. Changing behavior or stopping the pet clears the history.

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

## Inline React chat logo

Use `useInlinePet` for a logo inside an existing button. It tracks chat phase, reactions, page visibility and reduced motion. Your app owns the button and artwork. The hook skips the menu, drag controls, renderer and local storage.

```tsx
"use client";
import { useInlinePet } from "@hkgonebad/pet/inline";
import "@hkgonebad/pet/motion.css";

export function ChatLogo({ phase }: { phase: "idle" | "thinking" | "talking" }) {
  const { pet, state } = useInlinePet({ phase });
  return (
    <span aria-hidden="true" onPointerEnter={() => pet.hover("body")}
      data-pet-motion={!state.paused && !state.suspended && !state.reducedMotion}
      data-pet-action={state.action ?? ""} data-pet-phase={state.phase}>
      <img data-pet-art src="/logo.svg" width="32" height="32" alt="" />
    </span>
  );
}
```

Give the parent button an accessible name. The CSS is optional. Both hooks accept a `behavior` object. Call `pet.event("chat.done")` once the phase returns to idle to play a success reaction.

## Advanced React integration

```tsx
"use client";
import { usePet } from "@hkgonebad/pet/react";
import "@hkgonebad/pet/motion.css";
const appearances = ["coat", "casual"]; // Keep this array stable.
export function Companion({openChat, phase = "idle"}) {
  const {pet, state, shellRef} = usePet({appearances, storageKey: "my-pet", phase});
  const position = state.position
    ? { left: state.position.x, top: state.position.y }
    : { bottom: 16, [state.side]: 16 };
  const style = { position: "fixed" as const, ...position };
  return <div ref={shellRef} style={style}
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

## Try a signature move

Try **Truck mode** on Tick Robot, **Discharge** on Orbit Drone, **Cast** on a wizard or **Last grin** on the Cheshire Cat. Copy a move in **Motion** before experimenting. Joint positions and part opacity are saved in the same frames. A move can include `smooth: true` and a plain `line` up to 140 characters. The Studio and `createPet` show the line during playback. In a custom renderer, read `skin.actions[action]?.line` while the action is active and use `textContent`.

In local Studio, **Suggest with AI** uses the provider in **AI settings**. It sends the name, move, mood, traits and any chosen local dialogue style. Review the draft and choose **Use line** or **Discard**. Playback needs no AI calls. The static site supports manual editing only.

## Use app events and custom moves

```js
import { createPet, makeStarter, saveMove } from "@hkgonebad/pet";

const rabbit = makeStarter("white-rabbit");
const skin = saveMove(rabbit, "nod", {
  duration: 750,
  repeat: false,
  frames: [
    { at: 0, pose: {} },
    { at: 0.5, pose: { bones: { head: { rotate: 18 } } } },
    { at: 1, pose: {} }
  ]
}, { signature: true });

const pet = createPet(document.body, { skin });
pet.event("task.done");
```

Use `{ replace: true }` to edit an existing move. `setSignature(skin, "nod")` picks an existing move. Both helpers return a checked copy. Changing the signature maps `task.done` to the new move and replaces the old signature in the idle choices. Other event and touch settings stay as you set them.

For your own events, set `skin.behavior.events["report.ready"] = "nod"` before mounting the edited skin. Call `pet.event("report.ready")` from your app. Both browser controllers return `true` if a JSON pet started the move. Unknown events and paused, hidden or busy pets return `false`. A new accepted event replaces the current action. The host owns event sources, permissions and work queues. Pet never runs a task or calls a provider in response to a move.

Use `addEffect(skin, "right-hand", "wave", 1, "spark")` to attach a light to a hand at the second frame. The new joint is hidden in other moves. Remove it like any other joint. The matching MCP tool is `add_effect`. For the local API send `{ operation: "add-effect", skin, parent, move, frame, effect }` to `POST /api/pet`. Frame numbers start at zero.

The local Studio route `POST /api/pet` accepts `{ operation: "save-move", skin, id, clip, options }` or `{ operation: "set-signature", skin, id }`. The matching MCP tools are `save_move` and `set_signature`. They take `name` for the move ID and use top-level `replace` and `signature` flags on save.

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

## Optional MCP tools

The runtime works without MCP or Zod. To run the MCP server, install the tools below. If your app uses an older Zod version, use a separate folder with Pet and these tools to avoid changing your app’s dependencies.

```sh
npm install -D @modelcontextprotocol/server@2.4.0 zod@4.6.7
npx pet-mcp
```

In a Pet source checkout, `npm ci` already includes these tools. Run `npm run mcp` for the stdio server. See [publishing](https://github.com/hkgonebad/pet/blob/main/.github/PUBLISHING.md) for the release workflow.
