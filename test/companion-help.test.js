import assert from "node:assert/strict";
import test from "node:test";
import { askProvider } from "../src/companion/browser/ask.ts";
import { contextsEqual, validateContext } from "../src/companion/core/context.ts";
import { selectTip } from "../src/companion/core/tips.ts";

const context = {
  version: 1,
  hostId: "app",
  pageId: "inbox",
  topicIds: ["draft"],
  actionIds: ["open"],
  ai: "ready",
  phase: "ready",
  facts: { private: "local" },
  revision: 2,
};

test("context changes include actions and facts even when the revision stays the same", () => {
  const saved = validateContext(context);
  assert(contextsEqual(saved, context));
  assert(!contextsEqual(saved, { ...context, actionIds: [] }));
  assert(!contextsEqual(saved, { ...context, facts: { private: "changed" } }));
  assert.equal(validateContext({ ...context, facts: [] }), null);
  saved.topicIds.pop();
  assert.equal(context.topicIds.length, 1);
});
test("tip limits and cooldowns are checked for each tip", () => {
  const prefs = { tips: true, dismissedTips: [] },
    tip = { id: "tip", content: "hello" };
  const seen = new Map();
  const pick = (settings) => selectTip([{ ...tip, ...settings }], context, prefs, seen, false);
  assert.equal(pick({ maxPerSession: 0 }), null);
  seen.set("tip", { count: 1, shownAt: Date.now() - 360000 });
  assert.equal(pick({ maxPerSession: 1 }), null);
  assert.equal(pick({ maxPerSession: 2 }).id, "tip");
  assert.equal(pick({ cooldownMs: 600000 }), null);
  assert.equal(selectTip([tip], context, prefs, seen, true), null);
  assert.equal(selectTip([tip], context, { ...prefs, tips: false }, seen, false), null);
});

test("a complete answer sends only approved input and ignores late text", async () => {
  const chunks = [];
  const answer = await askProvider(
    {
      async askStream(input, signal, send) {
        assert.deepEqual(input, {
          question: "help",
          pageId: "inbox",
          contextRevision: 2,
          topicIds: ["draft"],
        });
        assert(!signal.aborted);
        send({ type: "text", text: "Try " });
        send({ type: "text", text: "this" });
        send({ type: "stop" });
        send({ type: "text", text: "extra" });
      },
    },
    context,
    "help",
    new AbortController(),
    (value) => chunks.push(value),
  );
  assert.equal(answer, "Try this");
  assert.deepEqual(chunks, ["Try ", "Try this"]);
});

test("stream errors, missing stop, empty output, abort and timeout cannot count as success", async () => {
  for (const type of ["error", "text", "stop"]) {
    await assert.rejects(
      askProvider(
        {
          async askStream(_input, _signal, send) {
            send({ type, text: "unfinished" });
          },
        },
        context,
        "?",
        new AbortController(),
        () => {},
      ),
    );
  }
  const stuck = { ask: () => new Promise(() => {}) };
  const controller = new AbortController();
  const pending = askProvider(stuck, context, "?", controller, () => {});
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  await assert.rejects(
    askProvider(stuck, context, "?", new AbortController(), () => {}, 5),
    { name: "TimeoutError" },
  );
});
