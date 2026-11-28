import { afterEach, describe, expect, it, vi } from "vitest";
import { InMemoryCache } from "../src/infrastructure/redis/cache.adapter.js";
import { htmlToText } from "../src/infrastructure/web-research/reader.adapter.js";
import { searxngSearch } from "../src/infrastructure/web-research/searxng.adapter.js";
import { UnsafeUrlError, assertPublicHttpUrl } from "../src/infrastructure/web-research/ssrf.guard.js";
import { WebResearchService } from "../src/infrastructure/web-research/web-research.service.js";

const originalEnv = { ...process.env };

afterEach(() => {
  vi.unstubAllGlobals();
  process.env = { ...originalEnv };
});

const response = (body: string, ok = true, status = 200): Response =>
  ({
    ok,
    status,
    headers: { get: () => "text/html; charset=utf-8" },
    text: async () => body,
    json: async () => JSON.parse(body),
  }) as Response;

describe("ssrf guard", () => {
  it("acepta URLs públicas", () => {
    expect(assertPublicHttpUrl("https://example.org/article").hostname).toBe("example.org");
  });

  it("rechaza hosts privados, esquemas raros y credenciales", () => {
    for (const url of [
      "http://localhost:8888",
      "http://127.0.0.1",
      "http://10.0.0.5",
      "http://192.168.1.2",
      "file:///etc/passwd",
      "https://user:pass@example.org",
      "http://foo.local",
    ]) {
      expect(() => assertPublicHttpUrl(url)).toThrow(UnsafeUrlError);
    }
  });
});

describe("SearXNG adapter", () => {
  it("filtra resultados inseguros y deduplica", async () => {
    process.env.SEARXNG_URL = "http://127.0.0.1:8888";
    const searchSpy = vi.fn().mockResolvedValue(
      response(
        JSON.stringify({
          results: [
            { title: "A", url: "https://example.org/a", content: "uno", engine: "bing" },
            { title: "B", url: "https://example.org/a", content: "dup" },
            { title: "C", url: "http://127.0.0.1/admin", content: "privado" },
          ],
        }),
      ),
    );
    vi.stubGlobal("fetch", searchSpy);
    const results = await searxngSearch("derivadas", { limit: 5 });
    expect(results).toHaveLength(1);
    expect(results[0]?.url).toBe("https://example.org/a");
    expect(results[0]?.snippet).toBe("uno");
    const requested = new URL(String(searchSpy.mock.calls[0]?.[0]));
    expect(requested.searchParams.get("format")).toBe("json");
  });
});

describe("lector de páginas", () => {
  it("extrae texto útil y descarta scripts", () => {
    const text = htmlToText("<html><script>alert(1)</script><h1>Título</h1><p>Hola &amp; adiós</p></html>");
    expect(text).toContain("Título");
    expect(text).toContain("Hola & adiós");
    expect(text).not.toContain("alert");
  });

  it("usa lectura directa cuando Jina está desactivada", async () => {
    process.env.JINA_READER = "off";
    const fetchSpy = vi.fn().mockResolvedValue(response("<html><body><p>Contenido</p></body></html>"));
    vi.stubGlobal("fetch", fetchSpy);
    const service = new WebResearchService(new InMemoryCache());
    const page = await service.open("https://example.org/doc");
    expect(page.text).toContain("Contenido");
    expect(page.source).toBe("direct");
  });

  it("cachea búsquedas repetidas", async () => {
    process.env.SEARXNG_URL = "http://127.0.0.1:8888";
    const fetchSpy = vi.fn().mockResolvedValue(
      response(JSON.stringify({ results: [{ title: "A", url: "https://example.org/a", content: "x" }] })),
    );
    vi.stubGlobal("fetch", fetchSpy);
    const service = new WebResearchService(new InMemoryCache());
    await service.search("tema");
    await service.search("tema");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
