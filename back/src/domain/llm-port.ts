export const LLM_PORT = Symbol("LlmPort");

export interface LlmToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface LlmContentPart {
  type: "text" | "image_url";
  text?: string;
  image_url?: { url: string };
}

export interface LlmMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | LlmContentPart[];
  /** Preserve verbatim: some providers require the exact assistant message. */
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
  name?: string;
}

export interface LlmRequest {
  model: string;
  messages: LlmMessage[];
  tools: Array<Record<string, unknown>>;
  temperature?: number;
  maxTokens?: number;
}

export interface LlmResponse {
  text?: string;
  toolCalls: LlmToolCall[];
  /** The exact assistant message returned by the provider. */
  rawAssistantMessage: LlmMessage;
  usage?: { promptTokens: number; completionTokens: number };
}

export interface LlmPort {
  readonly kind: "openrouter" | "mock";
  act(request: LlmRequest): Promise<LlmResponse>;
}
