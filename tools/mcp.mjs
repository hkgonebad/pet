#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { getControls, readCommand } from "../src/command.js";
import { addJoint, blankSkin, imageSkin, removeJoint, spriteSkin } from "../src/editor.js";
import { editGuide, makeEditPrompt } from "../src/guide.js";
import { makeSkin, presets } from "../src/presets.js";
import { readSkin, sampleAction } from "../src/skin.js";

const server = new McpServer({ name: "pet", version: "0.2.0" });
const text = (value) => ({
  content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }],
});
const tool = (name, description, schema, run) =>
  server.registerTool(
    name,
    {
      description,
      inputSchema: z.object(schema),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async (args) => {
      try {
        return text(await run(args));
      } catch (error) {
        return { ...text(error.message), isError: true };
      }
    },
  );
tool(
  "pet_guide",
  "Read the body, movement, behavior and art rules before building a pet.",
  {},
  () => editGuide,
);
tool("list_pets", "List 48 original MIT starter skins. Bring your own brand art.", {}, () =>
  presets.map(({ id, name, role }) => ({ id, name, role })),
);
tool(
  "get_pet",
  "Get a named example or an original blank skeleton.",
  { id: z.string().max(80).optional() },
  ({ id }) => (id ? makeSkin(id) : blankSkin()),
);
tool(
  "validate_pet",
  "Validate full skin JSON. Return a clean copy or a clear error; never execute it.",
  { skin: z.unknown() },
  ({ skin }) => readSkin(skin),
);
tool(
  "remove_limb",
  "Remove a joint, children and all their move references; return a new skin.",
  { skin: z.unknown(), id: z.string() },
  ({ skin, id }) => removeJoint(readSkin(skin), id),
);
tool(
  "add_limb",
  "Add an editable joint and drawing part under an existing joint.",
  {
    skin: z.unknown(),
    parent: z.string(),
    id: z.string(),
    shape: z.enum(["ellipse", "rect"]).optional(),
  },
  ({ skin, parent, id, shape }) => addJoint(readSkin(skin), parent, id, shape),
);
tool(
  "build_image_pet",
  "Attach user-supplied image parts to ordered joints. No image download or automatic rigging. Use image hrefs/data URLs and bones from pet_guide.",
  {
    name: z.string().max(80),
    width: z.number(),
    height: z.number(),
    parts: z.array(z.unknown()).max(512),
    bones: z.array(z.unknown()).max(128).optional(),
  },
  ({ name, width, height, parts, bones }) => imageSkin(name, width, height, parts, bones),
);
tool(
  "build_sprite_pet",
  "Build a pixel or smooth pet from a supplied grid of poses. Size is each cell's displayed size. Frame numbers start at zero.",
  {
    name: z.string().max(80).optional(),
    href: z.string().max(900000),
    width: z.number().optional(),
    height: z.number().optional(),
    columns: z.number().int().min(1).max(64),
    rows: z.number().int().min(1).max(64),
    frames: z.array(z.number().int()).max(119).optional(),
    duration: z.number().optional(),
    pixelated: z.boolean().optional(),
  },
  spriteSkin,
);
tool(
  "pet_edit_prompt",
  "Build an edit prompt for the user's AI. Includes the supplied skin; never calls a provider.",
  { skin: z.unknown(), request: z.string().min(1).max(4000) },
  ({ skin, request }) => makeEditPrompt(readSkin(skin), request),
);
tool(
  "get_controls",
  "List every bone, part, limit and named move for a skin.",
  { skin: z.unknown() },
  ({ skin }) => getControls(skin),
);
tool(
  "validate_command",
  "Validate a bone, face, outfit or action command. Returns data only; the host decides whether to apply it.",
  { skin: z.unknown(), command: z.unknown() },
  ({ skin, command }) => readCommand(readSkin(skin), command),
);
tool(
  "sample_action",
  "Read an action pose at progress 0 to 1. Does not move a live pet.",
  { skin: z.unknown(), action: z.string(), progress: z.number().min(0).max(1) },
  ({ skin, action, progress }) => sampleAction(readSkin(skin), action, progress),
);
await server.connect(new StdioServerTransport());
