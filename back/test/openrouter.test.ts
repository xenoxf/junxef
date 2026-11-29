import { afterEach, describe, expect, it, vi } from "vitest";
import type { ConfigService } from "@nestjs/config";
import { isFreeModel, OpenRouterAdapter } from "../src/infrastructure/llm/openrouter.adapter";
import { LlmAbortedError } from "../src/domain/llm-port";

const config = {
  get: (key: string, fallback?: unknown) => {
    if (key === "openRouter.apiKey") return "test-key";
    if (key === "openRouter.baseUrl") return "https://openrouter.ai/api/v1";
    if (key === "openRouter.fallbackModels") return [];
    if (key === "openRouter.maxModels") return 3;
    if (key === "openRouter.maxAttempts") return 3;
    return fallback;
  },
} as unknown as ConfigService;

const configWithLimits = (limits: { maxModels?: number; maxAttempts?: number; fallbacks?: string[] }) =>
  ({
    get: (key: string, fallback?: unknown) => {
      if (key === "openRouter.apiKey") return "test-key";
      if (key === "openRouter.baseUrl") return "https://openrouter.ai/api/v1";
      if (key === "openRouter.fallbackModels") return limits.fallbacks ?? [];
      if (key === "openRouter.maxModels") return limits.maxModels ?? 3;
      if (key === "openRouter.maxAttempts") return limits.maxAttempts ?? 3;
      return fallback;
    },
  }) as unknown as ConfigService;

afterEach(() => vi.unstubAllGlobals());

describe("OpenRouter adapter", () => {
  it("only accepts free model identifiers", () => {
    expect(isFreeModel("openrouter/free")).toBe(true);
    expect(isFreeModel("nvidia/nemotron-3.5-lightning:free")).toBe(true);
    expect(isFreeModel("anthropic/claude-sonnet-5.5")).toBe(false);
    expect(isFreeModel("openrouter/auto")).toBe(false);
  });

  it("rejects a non-free model before any HTTP call", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      new OpenRouterAdapter(config).act({
        model: "anthropic/claude-sonnet-5.5",
        messages: [],
        tools: [],
      }),
    ).rejects.toThrow("Modelo no permitido");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ignores non-free fallback models", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ error: { message: "rate limited" } }), { status: 429 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const withPaidFallback = {
      get: (key: string, fallback?: unknown) => {
        if (key === "openRouter.apiKey") return "test-key";
        if (key === "openRouter.fallbackModels") return ["backup:free", "paid-model"];
        return fallback;
      },
    } as unknown as ConfigService;

    await expect(
      new OpenRouterAdapter(withPaidFallback).act({
        model: "primary:free",
        messages: [],
        tools: [],
      }),
    ).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(6); // 2 free models × 3 attempts, paid ignored
  });

  it("maps sanitized tool names back to dotted names", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: "assistant",
                  content: "",
                  tool_calls: [
                    {
                      id: "call_1",
                      type: "function",
                      function: { name: "component_create", arguments: '{"name":"speechBubble"}' },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    const adapter = new OpenRouterAdapter(config);
    const result = await adapter.act({
      model: "free-model:free",
      messages: [{ role: "user", content: "hola" }],
      tools: [{ type: "function", function: { name: "component.create", description: "Create", parameters: {} } }],
    });

    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0]?.name).toBe("component.create");
    const body = JSON.parse((vi.mocked(fetch).mock.calls[0]?.[1] as RequestInit).body as string);
    expect(body.tools[0].function.name).toBe("component_create");
  });

  it("retries 3 times on 429 before giving up on a model", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: "rate limited" } }), { status: 429 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: "rate limited" } }), { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ choices: [{ message: { role: "assistant", content: "ok" } }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await new OpenRouterAdapter(config).act({
      model: "primary:free",
      messages: [{ role: "user", content: "hola" }],
      tools: [],
    });
    expect(result.text).toBe("ok");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    // Every retry attempt is cancellable, not just the first one.
    expect(fetchMock.mock.calls.every((call) => (call[1] as RequestInit).signal instanceof AbortSignal)).toBe(true);
  });

  it("rotates to the next free model after 3 failed attempts", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ error: { message: "rate limited" } }), { status: 429 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const withFallback = {
      get: (key: string, fallback?: unknown) => {
        if (key === "openRouter.apiKey") return "test-key";
        if (key === "openRouter.fallbackModels") return ["backup:free"];
        return fallback;
      },
    } as unknown as ConfigService;

    await expect(
      new OpenRouterAdapter(withFallback).act({
        model: "primary:free",
        messages: [{ role: "user", content: "hola" }],
        tools: [],
      }),
    ).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(6); // 3 attempts × 2 models
  });

  it.each([401, 403])(
    "aborts immediately on %i without retrying or rotating models",
    async (status) => {
      const fetchMock = vi.fn(async () =>
        new Response(JSON.stringify({ error: { message: "invalid api key" } }), { status }),
      );
      vi.stubGlobal("fetch", fetchMock);
      const withFallbacks = {
        get: (key: string, fallback?: unknown) => {
          if (key === "openRouter.apiKey") return "bad-key";
          if (key === "openRouter.fallbackModels") return ["backup-one:free", "backup-two:free"];
          return fallback;
        },
      } as unknown as ConfigService;

      await expect(
        new OpenRouterAdapter(withFallbacks).act({
          model: "primary:free",
          messages: [{ role: "user", content: "hola" }],
          tools: [],
        }),
      ).rejects.toThrow("invalid api key");

      // Authentication failures are not transient: no per-model retries and no
      // fallback rotation, otherwise a bad key would burn 9 HTTP calls.
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it("does not issue any HTTP call when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      new OpenRouterAdapter(config).act(
        { model: "primary:free", messages: [], tools: [] },
        controller.signal,
      ),
    ).rejects.toBeInstanceOf(LlmAbortedError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes the signal to every attempt and never retries an aborted request", async () => {
    const controller = new AbortController();
    const signals: AbortSignal[] = [];
    const fetchMock = vi.fn(
      async (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init.signal as AbortSignal;
          signals.push(signal);
          if (signal.aborted) {
            reject(new Error("aborted"));
            return;
          }
          signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const withFallback = {
      get: (key: string, fallback?: unknown) => {
        if (key === "openRouter.apiKey") return "test-key";
        if (key === "openRouter.fallbackModels") return ["backup:free"];
        return fallback;
      },
    } as unknown as ConfigService;

    const pending = new OpenRouterAdapter(withFallback).act(
      { model: "primary:free", messages: [], tools: [] },
      controller.signal,
    );
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1), { timeout: 500, interval: 5 });
    controller.abort();

    await expect(pending).rejects.toBeInstanceOf(LlmAbortedError);
    expect(fetchMock).toHaveBeenCalledTimes(1); // no retry and no model rotation
    expect(signals[0]?.aborted).toBe(true);
  });

  it("honours configured retry limits (3×3 is the default, not hardcoded)", async () => {
    const fetchMock = vi.fn(async () => new Response("rate limited", { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      new OpenRouterAdapter(configWithLimits({ maxModels: 1, maxAttempts: 1, fallbacks: ["backup:free"] })).act({
        model: "primary:free",
        messages: [],
        tools: [],
      }),
    ).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports the daily free quota exhaustion with an actionable message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: { message: "Rate limit exceeded: free-models-per-day" } }), { status: 429 })),
    );

    await expect(
      new OpenRouterAdapter(configWithLimits({ maxModels: 1, maxAttempts: 1 })).act({
        model: "openrouter/free",
        messages: [],
        tools: [],
      }),
    ).rejects.toThrow(/Cuota diaria.*10 créditos/s);
  });

  it("waits for Retry-After before retrying a 429", async () => {
    vi.useFakeTimers();
    try {
      const limited = new Response("rate limited", { status: 429, headers: { "Retry-After": "1" } });
      const ok = new Response(
        JSON.stringify({ choices: [{ message: { role: "assistant", content: "ok" } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
      const fetchMock = vi.fn().mockResolvedValueOnce(limited).mockResolvedValueOnce(limited).mockResolvedValueOnce(ok);
      vi.stubGlobal("fetch", fetchMock);

      const pending = new OpenRouterAdapter(configWithLimits({ maxModels: 1 })).act({
        model: "openrouter/free",
        messages: [],
        tools: [],
      });
      // 2 retries × 1000 ms from Retry-After; a short 200 ms backoff would not
      // have advanced far enough to issue the third call.
      await vi.advanceTimersByTimeAsync(2_500);
      await expect(pending).resolves.toMatchObject({ text: "ok" });
      expect(fetchMock).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
