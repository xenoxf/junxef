import { UnsafeUrlError, isSafeResultUrl } from "./ssrf.guard.js";

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  engine?: string;
}

interface SearxngResponse {
  results?: Array<{ title?: string; url?: string; content?: string; engine?: string }>;
}

const searchEndpoint = (): string => process.env.SEARXNG_URL ?? "http://127.0.0.1:8888";

/** Consulta el JSON API de un SearXNG propio (search.formats debe incluir `json`). */
export const searxngSearch = async (
  query: string,
  options: { limit?: number; language?: string } = {},
): Promise<SearchResult[]> => {
  if (!query.trim()) return [];
  const url = new URL("/search", searchEndpoint());
  url.searchParams.set("q", query.trim());
  url.searchParams.set("format", "json");
  if (options.language) url.searchParams.set("language", options.language);

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    throw new Error(`SearXNG respondió ${response.status}`);
  }
  const data = (await response.json()) as SearxngResponse;
  const seen = new Set<string>();
  const limit = Math.min(Math.max(options.limit ?? 5, 1), 10);
  const results: SearchResult[] = [];
  for (const item of data.results ?? []) {
    if (typeof item.url !== "string" || !isSafeResultUrl(item.url)) continue;
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    results.push({
      title: typeof item.title === "string" ? item.title : item.url,
      url: item.url,
      snippet: typeof item.content === "string" ? item.content.slice(0, 400) : "",
      engine: item.engine,
    });
    if (results.length >= limit) break;
  }
  return results;
};

export const isSearxngConfigured = (): boolean => Boolean(process.env.SEARXNG_URL);
export { UnsafeUrlError };
