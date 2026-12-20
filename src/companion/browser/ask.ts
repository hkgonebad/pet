import type { PetAiAdapter, PetContext } from "../core/types.js";

/** The host owns network access. A text stream succeeds only after an explicit stop. */
export async function askProvider(
  ai: PetAiAdapter,
  context: PetContext,
  question: string,
  controller: AbortController,
  onText: (text: string) => void,
  timeoutMs = 10000,
): Promise<string> {
  const { signal } = controller;
  const input = {
    question: question.slice(0, 500),
    pageId: context.pageId,
    contextRevision: context.revision,
    topicIds: [...context.topicIds],
  };
  let text = "";
  let stopped = false;
  let finished = false;
  const timer = setTimeout(
    () => controller.abort(new DOMException("Timed out", "TimeoutError")),
    timeoutMs,
  );
  let onAbort: () => void = () => {};
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(signal.reason);
  });
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    signal.throwIfAborted();
    const request = async () => {
      if (ai.askStream) {
        await ai.askStream(input, signal, (event) => {
          if (finished || signal.aborted || stopped) return;
          if (event.type === "error") controller.abort(new Error("Stream failed"));
          else if (event.type === "stop") stopped = true;
          else if (event.type === "text" && event.text) {
            text += event.text;
            onText(text);
          }
        });
        if (!stopped) throw new Error("Stream ended before stop");
      } else if (ai.ask) text = (await ai.ask(input, signal)).text;
      else throw new Error("No AI adapter");
      signal.throwIfAborted();
      if (!text.trim()) throw new Error("Empty answer");
      return text;
    };
    return await Promise.race([request(), aborted]);
  } finally {
    finished = true;
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
}
