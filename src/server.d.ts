export type TextMessage = { role: "system" | "user" | "assistant"; content: string };
export type TextEvent = { type: "text"; text: string } | { type: "done" };
export type ServerConfig = {
  protocol: "chat-completions" | "messages" | "responses" | "custom";
  endpoint: string;
  model: string;
  apiKeyEnv?: string;
  maxTokens?: number;
  timeoutMs?: number;
};
export type TextAdapter = {
  request(config: ServerConfig, messages: TextMessage[]): unknown;
  event(data: string): TextEvent | undefined;
  headers?(config: ServerConfig, key?: string): Record<string, string>;
};
export function readServerConfig(value: unknown): ServerConfig;
export function createProvider(
  config: ServerConfig,
  options?: {
    env?: Record<string, string | undefined>;
    fetch?: typeof fetch;
    adapter?: TextAdapter;
  },
): (request: { messages: TextMessage[]; signal?: AbortSignal }) => AsyncGenerator<TextEvent>;
