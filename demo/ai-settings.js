const presets = {
  openai: { protocol: "responses", endpoint: "https://api.openai.com/v1/responses" },
  anthropic: { protocol: "messages", endpoint: "https://api.anthropic.com/v1/messages" },
};

const form = document.querySelector("#settings");
const fields = form.querySelector("fieldset");
const provider = form.querySelector("#provider");
const custom = form.querySelector("#custom");
const protocol = form.querySelector("#protocol");
const endpoint = form.querySelector("#endpoint");
const model = form.querySelector("#model");
const key = form.querySelector("#key");
const keyHelp = form.querySelector("#key-help");
const connection = form.querySelector("#connection");
const disconnect = form.querySelector("#disconnect");
const saveButton = form.querySelector("button[value=save]");
const storageHelp = form.querySelector("#storage-help");
const status = form.querySelector("#status");
let saved;
const hasProvider = (source) => source === "saved" || source === "session";

function selectedProvider() {
  return presets[provider.value] ?? { protocol: protocol.value, endpoint: endpoint.value.trim() };
}

function showStatus(message, error = false) {
  status.textContent = message;
  status.toggleAttribute("data-error", error);
}

function showFields() {
  custom.hidden = provider.value !== "custom";
  endpoint.disabled = custom.hidden;
  endpoint.required = !custom.hidden;
  const selected = selectedProvider();
  keyHelp.textContent =
    hasProvider(saved?.source) &&
    saved.endpoint === selected.endpoint &&
    saved.protocol === selected.protocol
      ? "Leave blank to keep the current key for this endpoint, if it has one."
      : "Leave blank if this endpoint needs no key.";
}

function showConnection(settings) {
  saved = settings;
  const remembered = settings.storage === "persistent";
  saveButton.textContent = remembered ? "Save provider" : "Save for this session";
  disconnect.textContent = remembered ? "Remove saved provider" : "Disconnect provider";
  storageHelp.textContent = remembered
    ? "Saved settings are encrypted on this server and restored when it restarts."
    : "Settings reset on restart. Set PET_STUDIO_SECRET on the server to remember them.";
  connection.textContent = hasProvider(settings.source)
    ? `Provider saved · ${settings.model}`
    : settings.source === "environment"
      ? "Using the server’s environment settings."
      : "No provider saved.";
  disconnect.hidden = !hasProvider(settings.source) && !settings.unreadable;
  if (hasProvider(settings.source)) {
    provider.value =
      Object.keys(presets).find(
        (name) =>
          presets[name].protocol === settings.protocol &&
          presets[name].endpoint === settings.endpoint,
      ) ?? "custom";
    protocol.value = settings.protocol;
    endpoint.value = provider.value === "custom" ? settings.endpoint : "";
    model.value = settings.model;
  } else {
    form.reset();
  }
  key.value = "";
  showFields();
}

async function requestSettings(input) {
  const response = await fetch(
    "./api/ai/settings",
    input && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
  if (!response.headers.get("content-type")?.startsWith("application/json"))
    throw new Error("Start the local Pet Studio server with npm run demo to connect a provider.");
  const value = await response.json();
  if (!response.ok) throw new Error(value.error);
  return value;
}

async function update(operation) {
  fields.disabled = true;
  showStatus(operation === "test" ? "Testing the connection…" : "Updating settings…");
  try {
    const input = { operation };
    if (operation !== "disconnect") {
      Object.assign(input, selectedProvider(), { model: model.value.trim(), key: key.value });
    }
    const value = await requestSettings(input);
    if (operation === "test") {
      showStatus("Connection passed. Your provider returned a reply.");
    } else {
      showConnection(value);
      showStatus(
        operation === "save"
          ? value.storage === "persistent"
            ? "Provider saved. It will be restored after restart."
            : "Saved for this server session."
          : "Provider removed.",
      );
    }
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    fields.disabled = false;
  }
}

form.addEventListener("input", (event) => {
  if ([provider, protocol, endpoint].includes(event.target)) key.value = "";
  showFields();
  showStatus("");
});
form.addEventListener("submit", (event) => {
  event.preventDefault();
  update(event.submitter?.value === "save" ? "save" : "test");
});
disconnect.addEventListener("click", () => update("disconnect"));
window.addEventListener("pagehide", () => {
  key.value = "";
});

try {
  const settings = await requestSettings();
  if (!["saved", "session", "environment", "none"].includes(settings.source))
    throw new Error("AI settings are unavailable.");
  showConnection(settings);
  if (settings.unreadable)
    showStatus("The server could not open the saved provider. Save it again or remove it.", true);
  fields.disabled = false;
} catch (error) {
  connection.textContent = "AI settings unavailable.";
  showStatus(error.message, true);
}
