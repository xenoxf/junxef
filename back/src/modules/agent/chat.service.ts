import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { LLM_PORT, type LlmContentPart, type LlmMessage, type LlmPort } from "../../domain/llm-port";
import { AgentService } from "./agent.service";

export interface ChatLessonRef {
  title: string;
  query: string;
}

export interface ChatRequest {
  conversationId: string;
  text: string;
  imageDataUrls?: string[];
  history?: Array<{ role: "user" | "assistant"; content: string }>;
}

export interface ChatResponse {
  markdown: string;
  lesson: ChatLessonRef | null;
}

const CHAT_SYSTEM_PROMPT = `Eres un asistente conversacional tipo chat, claro y útil, en español salvo que el usuario escriba en otro idioma.
Responde SIEMPRE en Markdown bien formado: usa encabezados, listas, negritas, cursivas, código con lenguaje, tablas y citas cuando ayuden. No inventes datos; si no sabes algo dilo.
Además, decides si la petición pide explicar un concepto o tema que pueda explicarse mejor con una LECCIÓN ANIMADA en una pizarra (modo tablero con escena y narración).

Responde ÚNICAMENTE con un objeto JSON válido, sin texto antes ni después, con esta forma:
{
  "markdown": string,
  "lesson": null | { "title": string, "query": string }
}
- "lesson.title": título corto de la explicación animada.
- "lesson.query": una petición corta y autocontenida para generar la lección animada (p. ej. "Explica qué es un átomo con una escena animada").
- Usa null en "lesson" si no aplica (saludos, preguntas factuales simples, código, tareas que no son explicar un tema).
- Si el usuario adjunta imágenes o archivos, tenlos en cuenta.`;

const LESSON_PATTERN =
  /(explic|explain|ens[eé]ñ|teach|qu[eé]\s+es|what\s+is|c[oó]mo\s+funciona|how\s+(does|do)|aprende|learn|cu[eé]ntame|describe|defin)/i;

@Injectable()
export class ChatService {
  constructor(
    @Inject(LLM_PORT) private readonly llm: LlmPort,
    private readonly config: ConfigService,
    private readonly agentService: AgentService,
  ) {}

  async chat(request: ChatRequest): Promise<ChatResponse> {
    const history = (request.history ?? []).slice(-12);
    const userContent: LlmContentPart[] = [{ type: "text", text: request.text }];
    for (const url of request.imageDataUrls ?? []) {
      userContent.push({ type: "image_url", image_url: { url } });
    }
    const userMessage: LlmMessage =
      userContent.length === 1
        ? { role: "user", content: request.text }
        : { role: "user", content: userContent };

    const messages: LlmMessage[] = [
      { role: "system", content: CHAT_SYSTEM_PROMPT },
      ...history.map((message): LlmMessage => ({ role: message.role, content: message.content })),
      userMessage,
    ];

    const response = await this.llm.act(
      {
        model: this.config.get<string>("openRouter.planningModel") ?? "openrouter/free",
        messages,
        tools: [],
        temperature: 0.5,
        maxTokens: 2000,
      },
    );

    const parsed = parseChatResponse(response.text ?? extractText(response.rawAssistantMessage));
    const lesson = parsed.lesson ?? heuristicLesson(request.text);
    const result: ChatResponse = { markdown: parsed.markdown, lesson };

    await this.agentService.appendHistory(request.conversationId, [
      { role: "user", content: request.text },
      { role: "assistant", content: result.markdown },
    ]);

    return result;
  }
}

function extractText(message: LlmMessage): string {
  if (typeof message.content === "string") return message.content;
  return message.content
    .filter((part) => part.type === "text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("\n");
}

function parseChatResponse(raw: string): ChatResponse {
  const text = raw.trim();
  if (text.length === 0) return { markdown: "", lesson: null };
  const json = extractJson(text);
  if (json) {
    const markdown = typeof json.markdown === "string" ? json.markdown : typeof json.text === "string" ? json.text : null;
    if (markdown !== null) {
      return { markdown, lesson: normalizeLesson(json.lesson) };
    }
  }
  return { markdown: text, lesson: null };
}

function extractJson(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as unknown;
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function normalizeLesson(value: unknown): ChatLessonRef | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const title = typeof record.title === "string" ? record.title.trim() : "";
  const query = typeof record.query === "string" ? record.query.trim() : "";
  if (query.length === 0) return null;
  return { title: title.length > 0 ? title.slice(0, 120) : query.slice(0, 120), query: query.slice(0, 500) };
}

function heuristicLesson(userText: string): ChatLessonRef | null {
  if (!LESSON_PATTERN.test(userText)) return null;
  const cleaned = userText.replace(/\s+/g, " ").trim().slice(0, 500);
  if (cleaned.length === 0) return null;
  return { title: cleaned.slice(0, 80), query: cleaned };
}
