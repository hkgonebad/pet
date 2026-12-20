# Changelog

## 0.4.2

- Show Starters and Fan gallery side by side in Studio. Keep keyboard focus during loading and restore the previous collection with Undo.
- Search by character name or signature move. Browse results with the stage arrows or keyboard.
- Give the preview a larger stage, show live feelings in the editor, and make controls easier to tap on phones.
- Create a GitHub release and tag automatically once npm verifies the published package.

## 0.4.1

- Fix the GitHub Pages build error caused by JSX in the README.
- Add `useInlinePet` from `@hkgonebad/pet/inline` for React chat logos without menus, dragging or saved preferences.
- Fix hidden pets, startup under dialogs, reduced motion, animation duration and repeated tips.
- Refresh blocked help and approved actions when the page changes. Cancel stale AI requests and reject incomplete replies.
- Share behavior, body controls, card landings, throws and form focus across JSON pets.
- Keep drag, throws and outfit changes inside host screen limits. Preserve position when hidden.
- Add gesture matching and replay, custom menu items and outfit changes that can be interrupted.
- Map named moves to frames across sprite sheets. Load skin packs in Studio without adding them to the npm package.
- Add the public Studio, 56 starters across eight skeletons, personality settings and optional session memory.
- Add smooth motion, joint effects, part visibility, transformations and editable dialogue. Local Studio can request a single line for review.
- Create, copy and edit moves and set a signature in Studio, JavaScript, the local API or MCP.
- Report whether a JSON pet accepted an app event. Keep high-detail image imports within the skin limit.
- **MCP users** now install the authoring tools separately with `npm install -D @modelcontextprotocol/server@2.4.0 zod@4.6.7`. The browser runtime skips these packages.

## 0.4.0

- Add a `blocked` state for companions waiting for user input.
- Keep companion visibility accurate while suspended and track shown tips for dismissal and cooldowns.
- Add local Studio AI provider settings with connection tests and encrypted storage.

## 0.3.1

- Update the MCP server SDK and Zod to versions that fix dependency security advisories.

## 0.3.0

- Add a plain JavaScript mount, a React component and a custom element.
- Share action timing and interruption across the rig and companion. Switch skins and behavior while mounted.
- Add body roles for gaze and touch. Skip unchanged SVG attributes.
- Ship neutral starter art, TypeScript types, skin tools and an MCP server.
