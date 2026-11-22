import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type {
  LlmMessage,
  LlmPort,
  LlmRequest,
  LlmResponse,
  LlmToolCall,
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

const sanitizeToolName = (name: string): string => name.replaceAll(".", "_");

@Injectable()
export class OpenRouterAdapter implements LlmPort {
  readonly kind = "openrouter" as const;

  constructor(private readonly config: ConfigService) {}

  async act(request: LlmRequest): Promise<LlmResponse> {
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

    const fallbacks = this.config.get<string[]>("openRouter.fallbackModels") ?? [];
    const models = [request.model, ...fallbacks.filter((model) => model !== request.model)].slice(0, 3);
    let lastError = "Sin respuesta del modelo";

    for (const model of models) {
      try {
        const response = await fetch(`${baseUrl}/chat/completions`, {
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
          signal: AbortSignal.timeout(90_000),
        });

        if (!response.ok) {
          const detail = await response.text();
          lastError = `${model}: ${response.status} ${detail.slice(0, 160)}`;
          if (response.status === 401 || response.status === 403) break;
          continue;
        }

        const data = (await response.json()) as OpenRouterResponse;
        const message = data.choices?.[0]?.message;
        if (!message) {
          lastError = `${model}: respuesta sin mensaje (${JSON.stringify(data.error ?? {}).slice(0, 120)})`;
          continue;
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
          text: typeof message.content === "string" && message.content.length > 0 ? message.content : undefined,
          toolCalls,
          rawAssistantMessage,
          usage: {
            promptTokens: data.usage?.prompt_tokens ?? 0,
            completionTokens: data.usage?.completion_tokens ?? 0,
          },
        };
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
      }
    }

    throw new Error(lastError);
  }
}
