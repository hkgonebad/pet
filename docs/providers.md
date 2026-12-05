# AI providers

Import `@hkgonebad/pet/server` only in server code. The pet UI needs no provider. Keep your current chat backend if it already works.

```js
import { createProvider } from "@hkgonebad/pet/server";
const stream = createProvider({
  protocol: "responses",
  endpoint: "https://api.openai.com/v1/responses",
  model: process.env.PET_MODEL,
  apiKeyEnv: "PET_API_KEY"
});
for await (const event of stream({
  messages: [{role:"user", content:"Say hello"}],
  signal: request.signal
})) {
  // Forward normalized text/done events through your authenticated app route.
}
```

Config is server-owned: never let a public request choose endpoint, headers, environment variable names or model limits. Use authentication, rate limits and context limits in your own route. Keys come from the named environment variable, never client settings. HTTPS is required except localhost HTTP. Redirects are rejected. HTTP failures do not echo provider response bodies or keys.

| Protocol | Request | Stream text | Completion |
| --- | --- | --- | --- |
| chat-completions | messages, stream, max_completion_tokens | choices[0].delta.content/refusal | [DONE] |
| messages | system, messages, max_tokens | content_block_delta text_delta | message_stop |
| responses | instructions, input, max_output_tokens | response.output_text.delta/refusal.delta | response.completed |

The adapters support text messages and text SSE streams. They handle split UTF-8/CRLF chunks, cancellation, timeout, errors and incomplete streams. They do not execute tool calls or implement images/audio. Provider quirks such as older max_tokens fields, custom authentication or different payloads need a custom adapter:

```js
const stream = createProvider(
  {protocol:"custom", endpoint:"https://your-ai.example/stream", model:"your-model"},
  {adapter: {
    request: (config, messages) => ({engine:config.model, history:messages}),
    event: data => data === "end"
      ? {type:"done"}
      : {type:"text", text:JSON.parse(data).word}
  }}
);
```

Optional adapter.headers(config,key) supplies trusted server headers. This hook is code you write on your server, not JSON from a visitor. For WebSocket, non-SSE APIs, agent harnesses or tool-rich conversations, implement the same async text/done generator contract in your server and feed your chat UI normally.

Tests use fixtures and do not call a real provider. No universal provider compatibility or live credentials have been verified.

Sources: [OpenAI streaming](https://developers.openai.com/api/docs/guides/streaming-responses), [Anthropic streaming](https://platform.claude.com/docs/en/build-with-claude/streaming).
