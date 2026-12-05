/** Server-only text adapters. Never import this entry in a client component. */
if (typeof window !== "undefined") throw new Error("Pet provider adapters must run on a server.");
const protocols = ["chat-completions", "messages", "responses", "custom"];
export function readServerConfig(value) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some(
      (k) => !["protocol", "endpoint", "model", "apiKeyEnv", "maxTokens", "timeoutMs"].includes(k),
    )
  )
    throw new TypeError("Invalid server provider config.");
  if (!protocols.includes(value.protocol)) throw new TypeError("Unknown provider protocol.");
  const endpoint = new URL(value.endpoint);
  if (
    endpoint.username ||
    endpoint.password ||
    endpoint.hash ||
    endpoint.search ||
    (endpoint.protocol !== "https:" &&
      !(
        endpoint.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)
      ))
  )
    throw new TypeError("Use HTTPS, or HTTP on localhost, without URL credentials or query keys.");
  if (typeof value.model !== "string" || !value.model.trim() || value.model.length > 200)
    throw new TypeError("Provider model is required.");
  if (
    value.apiKeyEnv !== undefined &&
    (typeof value.apiKeyEnv !== "string" || !/^[A-Z][A-Z0-9_]{0,99}$/.test(value.apiKeyEnv))
  )
    throw new TypeError("Use an environment variable name, not a secret, in config.");
  const maxTokens = value.maxTokens ?? 2048,
    timeoutMs = value.timeoutMs ?? 60000;
  if (
    !Number.isInteger(maxTokens) ||
    maxTokens < 1 ||
    maxTokens > 1000000 ||
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1000 ||
    timeoutMs > 300000
  )
    throw new TypeError("Invalid provider limits.");
  return {
    protocol: value.protocol,
    endpoint: endpoint.href,
    model: value.model.trim(),
    apiKeyEnv: value.apiKeyEnv,
    maxTokens,
    timeoutMs,
  };
}
function readMessages(messages) {
  if (!Array.isArray(messages) || !messages.length || messages.length > 200)
    throw new TypeError("Provide 1 to 200 text messages.");
  let length = 0;
  const result = messages.map((m) => {
    if (
      !m ||
      !["system", "user", "assistant"].includes(m.role) ||
      typeof m.content !== "string" ||
      !m.content.trim()
    )
      throw new TypeError("Only system, user and assistant text messages are supported.");
    length += m.content.length;
    return { role: m.role, content: m.content };
  });
  if (length > 200000) throw new TypeError("Text context exceeds this adapter's limit.");
  return result;
}
async function* readSSE(body) {
  const reader = body.getReader(),
    decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      while (true) {
        const match = /\r?\n\r?\n/.exec(buffer);
        if (!match) break;
        const block = buffer.slice(0, match.index);
        if (block.length > 1048576) throw new Error("Provider event is too large.");
        buffer = buffer.slice(match.index + match[0].length);
        const data = block
          .split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).replace(/^ /, ""))
          .join("\n");
        if (data) yield data;
      }
      if (buffer.length > 1048576) throw new Error("Provider event is too large.");
      if (done) break;
    }
    if (buffer.trim()) throw new Error("Provider stream ended inside an event.");
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
const builtins = {
  "chat-completions": {
    request(config, messages) {
      return {
        model: config.model,
        messages,
        stream: true,
        max_completion_tokens: config.maxTokens,
      };
    },
    event(data) {
      if (data === "[DONE]") return { type: "done" };
      const event = JSON.parse(data);
      if (event.error) throw new Error("Provider returned a stream error.");
      if (event.choices?.[0]?.finish_reason === "length")
        throw new Error("Provider response reached its token limit.");
      const delta = event.choices?.[0]?.delta;
      if (delta?.tool_calls || event.choices?.[0]?.finish_reason === "tool_calls")
        throw new Error("This text adapter does not run tool calls.");
      if (typeof delta?.refusal === "string") return { type: "text", text: delta.refusal };
      if (typeof delta?.content === "string") return { type: "text", text: delta.content };
    },
  },
  messages: {
    request(config, messages) {
      return {
        model: config.model,
        stream: true,
        max_tokens: config.maxTokens,
        system: messages
          .filter((m) => m.role === "system")
          .map((m) => m.content)
          .join("\n"),
        messages: messages.filter((m) => m.role !== "system"),
      };
    },
    event(data) {
      const event = JSON.parse(data);
      if (event.type === "error") throw new Error("Provider returned a stream error.");
      if (event.type === "content_block_start" && event.content_block?.type === "tool_use")
        throw new Error("This text adapter does not run tool calls.");
      if (event.type === "content_block_delta" && event.delta?.type === "text_delta")
        return { type: "text", text: event.delta.text };
      if (event.type === "message_delta" && event.delta?.stop_reason === "max_tokens")
        throw new Error("Provider response reached its token limit.");
      if (event.type === "message_stop") return { type: "done" };
    },
  },
  responses: {
    request(config, messages) {
      return {
        model: config.model,
        stream: true,
        max_output_tokens: config.maxTokens,
        instructions: messages
          .filter((m) => m.role === "system")
          .map((m) => m.content)
          .join("\n"),
        input: messages.filter((m) => m.role !== "system"),
      };
    },
    event(data) {
      const event = JSON.parse(data);
      if (["error", "response.failed", "response.incomplete"].includes(event.type))
        throw new Error("Provider did not complete the response.");
      if (event.type === "response.output_item.added" && event.item?.type === "function_call")
        throw new Error("This text adapter does not run tool calls.");
      if (["response.output_text.delta", "response.refusal.delta"].includes(event.type))
        return { type: "text", text: event.delta };
      if (event.type === "response.completed") return { type: "done" };
    },
  },
};
/**
 * Custom adapter: {request(config,messages) -> JSON body, event(SSE data) -> text/done,
 * headers?(config,key) -> headers}. Supply code from your server, never from user JSON.
 */
export function createProvider(
  value,
  { env = process.env, fetch: send = globalThis.fetch, adapter } = {},
) {
  const config = readServerConfig(value);
  const selected = config.protocol === "custom" ? adapter : builtins[config.protocol];
  if (!selected || typeof selected.request !== "function" || typeof selected.event !== "function")
    throw new TypeError("A custom protocol needs a trusted request/event adapter.");
  return async function* stream({ messages, signal } = {}) {
    const checked = readMessages(messages);
    const key = config.apiKeyEnv ? env[config.apiKeyEnv] : undefined;
    if (config.apiKeyEnv && !key) throw new Error("The configured provider key is missing.");
    const headers = { "Content-Type": "application/json", Accept: "text/event-stream" };
    if (config.protocol === "messages") {
      headers["anthropic-version"] = "2023-06-01";
      if (key) headers["x-api-key"] = key;
    } else if (key) headers.Authorization = "Bearer " + key;
    if (selected.headers) Object.assign(headers, selected.headers(config, key));
    const timeout = AbortSignal.timeout(config.timeoutMs);
    const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const response = await send(config.endpoint, {
      method: "POST",
      redirect: "error",
      headers,
      body: JSON.stringify(selected.request(config, checked)),
      signal: requestSignal,
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error("Provider request failed (HTTP " + response.status + ").");
    }
    if (!response.headers.get("content-type")?.includes("text/event-stream")) {
      await response.body.cancel();
      throw new Error("Provider did not return an SSE stream.");
    }
    for await (const data of readSSE(response.body)) {
      requestSignal.throwIfAborted();
      const event = selected.event(data);
      if (!event) continue;
      if (event.type === "done") {
        yield { type: "done" };
        return;
      }
      if (event.type !== "text" || typeof event.text !== "string")
        throw new Error("Invalid provider adapter event.");
      if (event.text) yield { type: "text", text: event.text };
    }
    throw new Error("Provider stream ended before completion.");
  };
}
