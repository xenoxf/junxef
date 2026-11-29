import { Inject, Injectable } from "@nestjs/common";
import { CACHE_PORT, type CachePort } from "../../domain/ports.js";
import { readPage } from "./reader.adapter.js";
import { searxngSearch, type SearchResult } from "./searxng.adapter.js";
import { assertPublicHttpUrl } from "./ssrf.guard.js";

export interface ResearchContext {
  language?: string;
  limit?: number;
}

export interface OpenedPage {
  url: string;
  title: string;
  text: string;
  source: string;
}

@Injectable()
export class WebResearchService {
  constructor(@Inject(CACHE_PORT) private readonly cache: CachePort) {}

  async search(query: string, context: ResearchContext = {}): Promise<SearchResult[]> {
    const key = `web-search:${context.language ?? "any"}:${context.limit ?? 5}:${query.toLowerCase().trim()}`;
    const cached = await this.cache.get(key);
    if (cached) {
      try {
        return JSON.parse(cached) as SearchResult[];
      } catch {
        // cached payload corrupt: fall through to a fresh search
      }
    }
    const results = await searxngSearch(query, context);
    await this.cache.set(key, JSON.stringify(results), 600);
    return results;
  }

  async open(url: string): Promise<OpenedPage> {
    // Validar también antes de consultar la caché: una clave envenenada no debe
    // poder devolver contenido de una URL insegura. La clave es canónica.
    const safeUrl = assertPublicHttpUrl(url).toString();
    const key = `web-open:${safeUrl}`;
    const cached = await this.cache.get(key);
    if (cached) {
      try {
        return JSON.parse(cached) as OpenedPage;
      } catch {
        // fall through
      }
    }
    const page = await readPage(safeUrl);
    await this.cache.set(key, JSON.stringify(page), 900);
    return page;
  }
}
