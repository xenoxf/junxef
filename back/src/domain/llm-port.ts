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

/**
 * Raised when a generation is interrupted through its AbortSignal.
 * Adapters must not retry an aborted request: the caller has already decided
 * to stop the run, so burning more tokens/models is both slow and expensive.
 */
export class LlmAbortedError extends Error {
  override readonly name = "LlmAbortedError";

  constructor(message = "Generación cancelada") {
    super(message);
  }
}

export interface LlmPort {
  readonly kind: "openrouter" | "mock";
  /** `signal` is optional so existing single-argument adapters keep working. */
  act(request: LlmRequest, signal?: AbortSignal): Promise<LlmResponse>;
}
