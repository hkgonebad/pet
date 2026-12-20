#!/usr/bin/env node
import manifest from "../package.json" with { type: "json" };
import { makeStarter, starters } from "../src/bodies.js";
import { getControls, readCommand } from "../src/command.js";
import {
  addEffect,
  addJoint,
  blankSkin,
  imageSkin,
  removeJoint,
  saveMove,
  setSignature,
  spriteSkin,
} from "../src/editor.js";
import { editGuide, makeEditPrompt } from "../src/guide.js";
import { readSkin, sampleAction } from "../src/skin.js";

const [{ McpServer }, { StdioServerTransport }, { z }] = await Promise.all([
  import("@modelcontextprotocol/server"),
  import("@modelcontextprotocol/server/stdio"),
  import("zod/v4"),
]).catch((error) => {
  if (!["ERR_MODULE_NOT_FOUND", "ERR_PACKAGE_PATH_NOT_EXPORTED"].includes(error.code)) throw error;
  const packages = ["@modelcontextprotocol/server", "zod"].map(
    (name) => name + "@" + manifest.devDependencies[name],
  );
  console.error(
    "Pet MCP needs the optional authoring tools. Run npm install -D " + packages.join(" "),
  );
  process.exit(1);
});
const server = new McpServer({ name: "pet", version: manifest.version });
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
tool("list_pets", "List original MIT starter skins. Bring your own brand art.", {}, () =>
  starters.map(({ id, name, role }) => ({ id, name, role })),
);
tool(
  "get_pet",
  "Get a named example or an original blank skeleton.",
  { id: z.string().max(80).optional() },
  ({ id }) => (id ? makeStarter(id) : blankSkin()),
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
  "add_effect",
  "Attach a spark, bolt or pulse to a joint at one move frame. Frame numbers start at zero.",
  {
    skin: z.unknown(),
    parent: z.string(),
    move: z.string(),
    frame: z.number().int().min(0),
    effect: z.enum(["spark", "bolt", "pulse"]),
  },
  ({ skin, parent, move, frame, effect }) => addEffect(skin, parent, move, frame, effect),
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
const spriteGrid = {
  href: z.string().max(900000),
  columns: z.number().int().min(1).max(64),
  rows: z.number().int().min(1).max(64),
};
const spriteFrame = z.number().int().min(0).max(4095);
const spriteFrames = z.array(spriteFrame).min(1).max(119);
tool(
  "build_sprite_pet",
  "Build a pet from a grid of poses. Size is per cell. Map move names to a frame, sequence or clip. Sheet 0 is href, extra sheets start at 1. Frames start at 0 on each sheet.",
  {
    name: z.string().max(80).optional(),
    ...spriteGrid,
    width: z.number().optional(),
    height: z.number().optional(),
    frames: spriteFrames.optional(),
    extraSheets: z.array(z.object(spriteGrid)).max(7).optional(),
    moves: z
      .record(
        z.string(),
        z.union([
          spriteFrame,
          spriteFrames,
          z.strictObject({
            frames: spriteFrames,
            sheet: z.number().int().min(0).max(7).optional(),
            duration: z.number().int().optional(),
            repeat: z.boolean().optional(),
          }),
        ]),
      )
      .optional(),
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
  "save_move",
  "Return an edited skin with a new move. Set replace to edit an existing one, or signature to use it on task completion.",
  {
    skin: z.unknown(),
    name: z.string(),
    clip: z.unknown(),
    replace: z.boolean().optional(),
    signature: z.boolean().optional(),
  },
  ({ skin, name, clip, replace, signature }) => saveMove(skin, name, clip, { replace, signature }),
);
tool(
  "set_signature",
  "Use a move from this skin as its signature and task completion reaction.",
  { skin: z.unknown(), name: z.string() },
  ({ skin, name }) => setSignature(skin, name),
);
tool(
  "sample_action",
  "Read an action pose at progress 0 to 1. Does not move a live pet.",
  { skin: z.unknown(), action: z.string(), progress: z.number().min(0).max(1) },
  ({ skin, action, progress }) => sampleAction(readSkin(skin), action, progress),
);
await server.connect(new StdioServerTransport());
