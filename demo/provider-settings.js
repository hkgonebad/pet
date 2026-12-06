import { readFile } from "node:fs/promises";
import { draftSkin } from "../src/edit-server.js";
import { createProvider, readServerConfig } from "../src/server.js";
import {
  canRememberProvider,
  readProvider,
  removeProvider,
  saveProvider,
} from "./provider-store.js";

const keyName = "PET_STUDIO_SESSION_KEY";
const builtInProtocols = ["responses", "messages", "chat-completions"];
let current;
let unreadable = false;
let updateQueue = Promise.resolve();

export function studioProviderStatus() {
  const storage = canRememberProvider ? "persistent" : "session";
  if (current)
    return { source: canRememberProvider ? "saved" : "session", storage, ...current.details };
  return { source: process.env.PET_AI_CONFIG ? "environment" : "none", storage, unreadable };
}

function readConnection(input, previous) {
  if (!builtInProtocols.includes(input.protocol))
    throw new TypeError("Choose a supported API format.");
  if (typeof input.endpoint !== "string" || input.endpoint.length > 2048)
    throw new TypeError("Enter the full provider endpoint URL.");
  if (input.key !== undefined && (typeof input.key !== "string" || input.key.length > 4096))
    throw new TypeError("Enter a valid API key.");
  const key = (input.key ?? "").trim();
  if (key && !/^[!-~]+$/.test(key)) throw new TypeError("The API key cannot contain spaces.");
  const details = readServerConfig({
    protocol: input.protocol,
    endpoint: input.endpoint.trim(),
    model: input.model,
    maxTokens: 8192,
  });
  const savedKey =
    previous?.details.endpoint === details.endpoint &&
    previous?.details.protocol === details.protocol
      ? previous.options.env[keyName]
      : undefined;
  const secret = key || savedKey;
  return {
    details: { protocol: details.protocol, endpoint: details.endpoint, model: details.model },
    config: { ...details, apiKeyEnv: secret ? keyName : undefined },
    options: { env: secret ? { [keyName]: secret } : {} },
  };
}

export async function loadStudioProvider() {
  try {
    const saved = await readProvider();
    if (saved) current = readConnection(saved);
  } catch {
    unreadable = true;
  }
}

function updateProvider(input) {
  const next = updateQueue.then(async () => {
    if (input.operation === "disconnect") {
      await removeProvider().catch(() => {
        throw new Error("Could not remove the saved provider.");
      });
      current = undefined;
    } else {
      const connection = readConnection(input, current);
      if (canRememberProvider)
        await saveProvider({ ...connection.details, key: connection.options.env[keyName] }).catch(
          () => {
            throw new Error(
              "Could not save the provider securely. Check the server storage setup.",
            );
          },
        );
      current = connection;
    }
    unreadable = false;
    return studioProviderStatus();
  });
  updateQueue = next.catch(() => {});
  return next;
}

export async function changeStudioProvider(input) {
  if (["save", "disconnect"].includes(input.operation)) return updateProvider(input);
  if (input.operation !== "test") throw new TypeError("Choose test, save or disconnect.");
  const { config, options } = readConnection(input, current);

  const provider = createProvider({ ...config, maxTokens: 512, timeoutMs: 20000 }, options);
  let replied = false;
  for await (const event of provider({
    messages: [{ role: "user", content: "Reply with OK for a connection test." }],
  })) {
    if (event.type === "text" && event.text.trim()) replied = true;
  }
  if (!replied) throw new Error("The provider completed the test without returning text.");
  return { connected: true };
}

export async function draftWithStudioProvider(input) {
  if (unreadable) throw new Error("Open AI settings to replace or remove the saved provider.");
  if (current) return draftSkin(current.config, input, current.options);
  if (!process.env.PET_AI_CONFIG) return null;
  const config = JSON.parse(await readFile(process.env.PET_AI_CONFIG, "utf8"));
  return draftSkin(config, input);
}
