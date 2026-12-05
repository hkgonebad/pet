import assert from "node:assert/strict";
import test from "node:test";
import { createProvider, readServerConfig } from "../src/server.js";

const config = (protocol) => ({
  protocol,
  endpoint: "https://provider.example/api",
  model: "test-model",
  apiKeyEnv: "PET_KEY",
});
const messages = [
  { role: "system", content: "Be helpful" },
  { role: "user", content: "Hello" },
];
const response = (data) =>
  new Response(
    new ReadableStream({
      start(controller) {
        const bytes = new TextEncoder().encode(data);
        // Split every byte, including Unicode characters and CRLF boundaries.
        for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
        controller.close();
      },
    }),
    { headers: { "content-type": "text/event-stream" } },
  );
test("three request shapes stream Unicode text; unknown events are ignored", async () => {
  const cases = [
    [
      "chat-completions",
      'data: {"choices":[{"delta":{"content":"Hi 🌿"}}]}\r\n\r\ndata: [DONE]\r\n\r\n',
    ],
    [
      "messages",
      'data: {"type":"ping"}\n\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Hi 🌿"}}\n\ndata: {"type":"message_stop"}\n\n',
    ],
    [
      "responses",
      'data: {"type":"response.output_text.delta","delta":"Hi 🌿"}\n\ndata: {"type":"response.completed"}\n\n',
    ],
  ];
  for (const [protocol, data] of cases) {
    const stream = createProvider(config(protocol), {
      env: { PET_KEY: "fixture-key" },
      fetch: async (url, init) => {
        assert.equal(url, "https://provider.example/api");
        const body = JSON.parse(init.body);
        assert.equal(body.model, "test-model");
        assert.equal(body.stream, true);
        assert.equal(init.redirect, "error");
        if (protocol === "messages") {
          assert.equal(body.system, "Be helpful");
          assert.equal(init.headers["x-api-key"], "fixture-key");
        } else assert.equal(init.headers.Authorization, "Bearer fixture-key");
        if (protocol === "responses") assert.equal(body.instructions, "Be helpful");
        return response(data);
      },
    });
    assert.deepEqual(await Array.fromAsync(stream({ messages })), [
      { type: "text", text: "Hi 🌿" },
      { type: "done" },
    ]);
  }
});
test("missing keys, incomplete streams, unsafe config and provider errors fail clearly", async () => {
  assert.throws(() => readServerConfig({ ...config("messages"), apiKey: "secret" }));
  assert.throws(() =>
    readServerConfig({ ...config("messages"), endpoint: "http://remote.example/api" }),
  );
  assert.throws(() =>
    readServerConfig({
      ...config("messages"),
      endpoint: "https://provider.example/api?key=secret",
    }),
  );
  const stream = createProvider(config("responses"), {
    env: {},
    fetch: () => {
      throw new Error("Must not send");
    },
  });
  await assert.rejects(Array.fromAsync(stream({ messages })), /key is missing/);
  for (const body of [
    'data: {"type":"response.output_text.delta","delta":"partial"}\n\n',
    'data: {"type":"response.failed"}\n\n',
  ]) {
    const partial = createProvider(config("responses"), {
      env: { PET_KEY: "fixture" },
      fetch: async () => response(body),
    });
    await assert.rejects(Array.fromAsync(partial({ messages })), /complete|completion/);
  }
});
test("trusted custom adapters normalize a different SSE shape", async () => {
  const stream = createProvider(config("custom"), {
    env: { PET_KEY: "fixture" },
    fetch: async () => response('data: {"word":"hello"}\n\ndata: end\n\n'),
    adapter: {
      request: (config, messages) => ({ engine: config.model, history: messages }),
      event: (data) =>
        data === "end" ? { type: "done" } : { type: "text", text: JSON.parse(data).word },
    },
  });
  assert.deepEqual(await Array.fromAsync(stream({ messages })), [
    { type: "text", text: "hello" },
    { type: "done" },
  ]);
});
