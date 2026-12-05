# Bring your character and your AI

Pet supplies body rules, movement, moods and reactions. Your app owns AI access and when changes go live. There are no AI keys in browser settings or skin files.

## JavaScript

```js
import { blankSkin, removeJoint, spriteSkin, imageSkin } from "@hkgonebad/pet/editor";
import { readSkin } from "@hkgonebad/pet/skin";
import { createPetState } from "@hkgonebad/pet/behavior";
import { mountRig } from "@hkgonebad/pet/rig";

const skin = removeJoint(blankSkin(), "right-arm");
// Or build from a sheet; width/height mean one cell's displayed size.
const sprite = spriteSkin({href:"/my-sheet.png", columns:4, rows:2,
  width:96, height:96, frames:[0,1,2,3], duration:900, pixelated:true});
const pet = createPetState();
if (skin.behavior) pet.setBehavior(skin.behavior);
pet.start();
const rig = mountRig(document.querySelector("#pet"), readSkin(skin), {pet});
// rig.destroy() and pet.stop() on unmount.
```

`imageSkin(name, width, height, parts, bones?)` attaches image cutouts to joints. Pass parts with `shape:"image"` and `attrs:{href,x,y,width,height}`. Bones are ordered parent before child. The part coordinates are relative to its joint. Parts can also be vector shapes or sprite cells. Use original art, properly licensed art, or the user's own art.

`addJoint(skin,parent,id,shape)` adds an oval or rectangle. `removeJoint` removes a whole branch and cleans its animation references. Neither changes the input. Edit bone `scaleX/scaleY` for width and length; edit drawing attrs for local shape size. Both static and animated joint scales are supported. No specific number of limbs is required.

## Local HTTP API

Run `npm run dev`. The default address is `http://127.0.0.1:4321`; `PORT` can change it. This is a local developer server, not a public hosted service. It rejects outside origins and hostnames, limits request sizes and does not expose server files. It has no account system; add your own authentication and rate limits before building a public host.

| Request | Input / result |
| --- | --- |
| GET /api/guide | AI-readable rules |
| GET /api/characters | Names and IDs of available demo characters |
| POST /api/pet | JSON operation; returns `{skin}` |
| POST /api/ai | `{skin,request}`; returns a validated draft `{skin}` |

Pet operations: `create`; `character` with `id`; `validate` with `skin`; `remove-limb` with `skin,id`; `add-limb` with `skin,parent,id,shape`; `sprite` with `options` matching `spriteSkin`; `image` with `options:{name,width,height,parts,bones?}`. These return data and never write files or change the active browser pet.

Example body: `{"operation":"sprite","options":{"href":"/sheet.png","columns":4,"rows":1,"width":64,"height":64}}`. The caller must serve that image in its own app; the demo serves only its listed files. Embedded PNG/JPEG/WebP data URLs also work within the 1 MB skin limit.

## Bring an API key

Copy `server.example.json` to a private server config. Set the real model ID and the provider's exact endpoint/protocol. Set `maxTokens` high enough for the skin; a full rig can need much more than 2048 output tokens. In the server shell set `PET_AI_CONFIG` to that config path and set the API key environment variable named in the file (normally `PET_API_KEY`). Restart the dev server.

A request to `POST /api/ai` makes one explicit provider request. The server sends the edit rules, request and skin structure through the existing protocol adapter. Embedded image bytes are held locally and represented by placeholders; this is JSON editing, not image generation or visual understanding. Invalid JSON, stream errors and missing setup return errors, never a pretend result. Review the returned draft before applying it through your host.

Providers are fixture-tested, not live-account verified. See [provider request and stream contracts](providers.md). There is no universal subscription login: an AI app can use its own account through its supported MCP client, or the user can copy our prompt and paste the returned JSON. A chat subscription is not treated as an API key.

For new artwork, use the user's chosen image tool to produce transparent layers or a grid of complete poses. Import that output, attach layers to joints, then validate the skin. Automatic image segmentation, image-to-skeleton inference and direct image-generation provider adapters are still pending.

For page cards, forms, throws and landing rules, see [page awareness](page-awareness.md).

## MCP

Run `pet-mcp` from an installed package, or see the [MCP client example](lego-api.md#mcp-and-ai). From a source checkout, run `npm run mcp`.

Tools: `pet_guide`, `list_pets`, `get_pet`, `get_controls`, `validate_pet`, `validate_command`, `sample_action`, `add_limb`, `remove_limb`, `build_image_pet`, `build_sprite_pet`, `pet_edit_prompt`. `get_pet` without an ID returns the original full skeleton. All tools return data. They do not download images, read arbitrary files, call providers, apply browser changes or run generated code. A client can use its own AI to edit the JSON and call `validate_pet` before handing it back.

The server uses the official MCP SDK for protocol handling; the browser engine still has no runtime dependency. Register the installed MCP command with your AI client. Stdio initialize, discovery, tool calls and invalid-input replies are tested with a real child process.
