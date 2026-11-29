import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import configuration from "../src/config/configuration.js";
import { InMemoryCache } from "../src/infrastructure/redis/cache.adapter.js";
import { readPage, htmlToText } from "../src/infrastructure/web-research/reader.adapter.js";
import { searxngSearch } from "../src/infrastructure/web-research/searxng.adapter.js";
import {
  MAX_FETCH_BYTES,
  UnsafeUrlError,
  assertPublicHttpUrl,
  isSafeResultUrl,
} from "../src/infrastructure/web-research/ssrf.guard.js";
import { WebResearchService } from "../src/infrastructure/web-research/web-research.service.js";

const originalEnv = { ...process.env };

afterEach(() => {
  vi.unstubAllGlobals();
  process.env = { ...originalEnv };
});

const response = (body: string, ok = true, status = 200, extra: Record<string, string> = {}): Response =>
  ({
    ok,
    status,
    headers: {
      get: (name: string) =>
        extra[name.toLowerCase()] ?? (name.toLowerCase() === "content-type" ? "text/html; charset=utf-8" : null),
    },
    text: async () => body,
    json: async () => JSON.parse(body),
  }) as Response;

describe("ssrf guard", () => {
  it("acepta URLs públicas", () => {
    expect(assertPublicHttpUrl("https://example.org/article").hostname).toBe("example.org");
    expect(isSafeResultUrl("http://8.8.8.8/")).toBe(true);
    expect(isSafeResultUrl("https://[2001:4860:4860::8888]/")).toBe(true);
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

  it("bloquea IPv4 en decimal, octal y hexadecimal", () => {
    for (const url of [
      "http://2130706433/", // 127.0.0.1 en decimal
      "http://0177.0.0.1/", // octal
      "http://0x7f000001/", // hexadecimal
      "http://127.1/", // forma corta
      "http://0/", // 0.0.0.0
      "http://3232235777/", // 192.168.1.1
    ]) {
      expect(() => assertPublicHttpUrl(url), url).toThrow(UnsafeUrlError);
      expect(isSafeResultUrl(url), url).toBe(false);
    }
  });

  it("bloquea IPv6 privada, link-local, mapeada e IPv4 compatible", () => {
    for (const url of [
      "http://[::1]/",
      "http://[::]/",
      "http://[::ffff:127.0.0.1]/",
      "http://[::ffff:7f00:1]/",
      "http://[::7f00:1]/",
      "http://[fc00::1]/",
      "http://[fd00::1]/",
      "http://[fe80::1]/",
      "http://[ff02::1]/",
      "http://[2001:db8::1]/",
      "http://[64:ff9b::7f00:1]/",
    ]) {
      expect(() => assertPublicHttpUrl(url), url).toThrow(UnsafeUrlError);
      expect(isSafeResultUrl(url), url).toBe(false);
    }
  });

  it("bloquea metadata, sufijos reservados y normaliza mayúsculas/puntos", () => {
    for (const url of [
      "http://169.254.169.254/latest/meta-data/",
      "http://LOCALHOST./admin",
      "http://api.internal/",
      "http://foo.localdomain.local/",
      "http://foo%2elocal/",
      "javascript:alert(1)",
      "data:text/html,hola",
      "ftp://example.org/f",
    ]) {
      expect(isSafeResultUrl(url), url).toBe(false);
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
            { title: "D", url: "http://2130706433/", content: "privado ofuscado" },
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

  it("Jina está desactivada por defecto: SearXNG se auto-hospeda y OpenRouter es la única API externa", async () => {
    delete process.env.JINA_READER;
    expect(configuration().webResearch.jinaReader).toBe("off");
    const fetchSpy = vi.fn().mockResolvedValue(response("<html><body><p>Directo</p></body></html>"));
    vi.stubGlobal("fetch", fetchSpy);
    const page = await readPage("https://example.org/doc");
    expect(page.source).toBe("direct");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain("example.org");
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

  it("sigue redirecciones manualmente y revalida cada destino público", async () => {
    process.env.JINA_READER = "off";
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(response("", true, 302, { location: "https://segundo.example/page" }))
      .mockResolvedValueOnce(response("", true, 301, { location: "/final" }))
      .mockResolvedValueOnce(response("<html><body><p>Final</p></body></html>"));
    vi.stubGlobal("fetch", fetchSpy);
    const page = await readPage("https://primero.example/inicio");
    expect(page.text).toContain("Final");
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(String(fetchSpy.mock.calls[1]?.[0])).toContain("segundo.example");
    for (const [, init] of fetchSpy.mock.calls) {
      expect(init).toMatchObject({ redirect: "manual" });
      expect((init?.headers as Record<string, string>)["User-Agent"]).toBe("junxef-web-reader/0.1");
      expect(init?.signal).toBeDefined();
    }
  });

  it("no sigue un redirect de un servidor local a 127.0.0.1", async () => {
    process.env.JINA_READER = "off";
    const server = createServer((req, res) => {
      if (req.url === "/start") {
        res.writeHead(302, { location: "http://127.0.0.1/secret" });
        res.end();
        return;
      }
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("SECRETO");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    const realFetch = globalThis.fetch;
    const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      // El guard exige un host público: enrutamos ese host al servidor local.
      if (url.hostname === "public.example") {
        url.protocol = "http:";
        url.hostname = "127.0.0.1";
        url.port = String(port);
      }
      return realFetch(url, init);
    });
    vi.stubGlobal("fetch", fetchSpy);
    try {
      await expect(readPage("https://public.example/start")).rejects.toBeInstanceOf(UnsafeUrlError);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("rechaza esquemas no http/https en Location", async () => {
    process.env.JINA_READER = "off";
    const fetchSpy = vi.fn().mockResolvedValueOnce(response("", true, 302, { location: "file:///etc/passwd" }));
    vi.stubGlobal("fetch", fetchSpy);
    await expect(readPage("https://primero.example/inicio")).rejects.toBeInstanceOf(UnsafeUrlError);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("como máximo tres saltos", async () => {
    process.env.JINA_READER = "off";
    const fetchSpy = vi.fn().mockResolvedValue(response("", true, 302, { location: "/otro" }));
    vi.stubGlobal("fetch", fetchSpy);
    await expect(readPage("https://primero.example/inicio")).rejects.toThrow(/Demasiadas redirecciones/);
    expect(fetchSpy).toHaveBeenCalledTimes(4);
  });

  it("limita el cuerpo a MAX_FETCH_BYTES", async () => {
    process.env.JINA_READER = "off";
    const big = new Response("x".repeat(MAX_FETCH_BYTES + 4096), {
      headers: { "content-type": "text/plain" },
    });
    const fetchSpy = vi.fn().mockResolvedValueOnce(big);
    vi.stubGlobal("fetch", fetchSpy);
    const page = await readPage("https://example.org/big");
    expect(page.text).toHaveLength(MAX_FETCH_BYTES);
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

  it("el servicio valida antes de consultar la caché", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const service = new WebResearchService(new InMemoryCache());
    await expect(service.open("http://2130706433/admin")).rejects.toBeInstanceOf(UnsafeUrlError);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
