import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  LlmAbortedError,
  type LlmMessage,
  type LlmPort,
  type LlmRequest,
  type LlmResponse,
  type LlmToolCall,
} from "../../domain/llm-port";

interface OpenRouterResponse {
  choices?: Array<{
    message?: {
      role?: string;
      content?: string | null;
      tool_calls?: Array<{
        id?: string;
        type?: string;
        function?: { name?: string; arguments?: string };
      }>;
    };
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: { message?: string; code?: string | number };
}

const MAX_MODELS = 3;
const MAX_ATTEMPTS_PER_MODEL = 3;

/** Only the Free Models Router or an explicit `:free` model may be used. */
export const isFreeModel = (id: string): boolean =>
  id === "openrouter/free" || id.endsWith(":free");

const sanitizeToolName = (name: string): string => name.replaceAll(".", "_");

const throwIfAborted = (signal?: AbortSignal): void => {
  if (signal?.aborted) throw new LlmAbortedError();
};

/** Backoff that also wakes up immediately when the run is cancelled. */
const sleep = (ms: number, signal?: AbortSignal): Promise<void> => {
  throwIfAborted(signal);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new LlmAbortedError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
};

/** True for transient errors where retrying the model can yield a response. */
const isRetryable = (status: number): boolean =>
  status === 408 || status === 429 || status >= 500;

/**
 * 401/403 means the key is invalid or lacks permission. Retrying or rotating
 * models cannot fix that, so this error bypasses the retry loop entirely.
 */
class OpenRouterAuthError extends Error {}

@Injectable()
export class OpenRouterAdapter implements LlmPort {
  readonly kind = "openrouter" as const;

  constructor(private readonly config: ConfigService) {}

  async act(request: LlmRequest, signal?: AbortSignal): Promise<LlmResponse> {
    throwIfAborted(signal);
    const apiKey = this.config.get<string | null>("openRouter.apiKey");
    if (!apiKey) throw new Error("OPENROUTER_API_KEY is not configured");
    const baseUrl = this.config.get<string>("openRouter.baseUrl") ?? "https://openrouter.ai/api/v1";

    const nameMap = new Map<string, string>();
    const tools = request.tools.map((tool) => {
      const definition = (tool as { function?: { name?: string } }).function;
      const original = definition?.name ?? "unknown";
      const safe = sanitizeToolName(original);
      nameMap.set(safe, original);
      return { ...tool, function: { ...definition, name: safe } };
    });

    if (!isFreeModel(request.model)) {
      throw new Error(`Modelo no permitido: ${request.model}. Solo se permite openrouter/free o modelos :free`);
    }
    const fallbacks = this.config.get<string[]>("openRouter.fallbackModels") ?? [];
    const models = [
      request.model,
      ...fallbacks.filter((model) => model !== request.model && isFreeModel(model)),
    ].slice(0, MAX_MODELS);
    const problems: string[] = [];

    for (const model of models) {
      for (let attempt = 1; attempt <= MAX_ATTEMPTS_PER_MODEL; attempt++) {
        throwIfAborted(signal);
        try {
          const response = await this.fetchCompletion(
            `${baseUrl}/chat/completions`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json",
                "HTTP-Referer": "https://github.com/xenoxf/junxef",
                "X-Title": "junxef",
              },
              body: JSON.stringify({
                model,
                messages: request.messages,
                tools,
                tool_choice: "auto",
                temperature: request.temperature ?? 0.7,
                max_tokens: request.maxTokens,
              }),
            },
            signal,
          );
          throwIfAborted(signal);

          if (!response.ok) {
            const detail = await response.text();
            const problem = `${model}: ${response.status} ${detail.slice(0, 120)}`;
            problems.push(problem);
            if (response.status === 401 || response.status === 403) {
              throw new OpenRouterAuthError(problem);
            }
            if (isRetryable(response.status) && attempt < MAX_ATTEMPTS_PER_MODEL) {
              await sleep(200 * 2 ** (attempt - 1) + Math.floor(Math.random() * 120), signal);
              continue;
            }
            break; // try the next model
          }

          const data = (await response.json()) as OpenRouterResponse;
          throwIfAborted(signal);
          const message = data.choices?.[0]?.message;
          if (!message) {
            problems.push(`${model}: respuesta sin mensaje`);
            break;
          }

          const toolCalls: LlmToolCall[] = (message.tool_calls ?? []).map((call, index) => {
            let args: Record<string, unknown> = {};
            try {
              const parsed = JSON.parse(call.function?.arguments ?? "{}") as unknown;
              if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                args = parsed as Record<string, unknown>;
              }
            } catch {
              args = {};
            }
            const safeName = call.function?.name ?? "unknown";
            return {
              id: call.id ?? `call_${index}`,
              name: nameMap.get(safeName) ?? safeName,
              args,
            };
          });

          const rawAssistantMessage: LlmMessage = {
            role: "assistant",
            content: message.content ?? "",
            ...(toolCalls.length > 0
              ? {
                  tool_calls: (message.tool_calls ?? []).map((call, index) => ({
                    id: call.id ?? `call_${index}`,
                    type: "function" as const,
                    function: {
                      name: call.function?.name ?? "unknown",
                      arguments: call.function?.arguments ?? "{}",
                    },
                  })),
                }
              : {}),
          };

          return {
            text:
              typeof message.content === "string" && message.content.length > 0
                ? message.content
                : undefined,
            toolCalls,
            rawAssistantMessage,
            usage: {
              promptTokens: data.usage?.prompt_tokens ?? 0,
              completionTokens: data.usage?.completion_tokens ?? 0,
            },
          };
        } catch (error) {
          // Cancellation is terminal: no per-model retries and no fallback
          // rotation, otherwise a cancelled run would keep burning HTTP calls.
          if (signal?.aborted || error instanceof LlmAbortedError) {
            throw new LlmAbortedError();
          }
          if (error instanceof OpenRouterAuthError) throw error;
          const problem = error instanceof Error ? error.message : String(error);
          problems.push(problem);
          if (problem.includes("OPENROUTER_API_KEY")) throw error;
          if (attempt < MAX_ATTEMPTS_PER_MODEL) {
            await sleep(200 * 2 ** (attempt - 1), signal);
            continue;
          }
        }
      }
    }

    throw new Error(problems.at(-1) ?? "Sin respuesta del modelo");
  }

  /**
   * Every attempt receives an AbortSignal linked to the caller's signal plus
   * the original 90s per-request timeout. The link is removed on settlement so
   * a long retry loop cannot leak listeners.
   */
  private fetchCompletion(url: string, init: RequestInit, signal?: AbortSignal): Promise<Response> {
    throwIfAborted(signal);
    const controller = new AbortController();
    const forwardAbort = (): void => controller.abort(signal?.reason);
    signal?.addEventListener("abort", forwardAbort, { once: true });
    const timer = setTimeout(() => controller.abort(new Error("LLM_REQUEST_TIMEOUT")), 90_000);
    return fetch(url, { ...init, signal: controller.signal }).finally(() => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", forwardAbort);
    });
  }
}
