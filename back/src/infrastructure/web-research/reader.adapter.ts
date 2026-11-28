import { MAX_FETCH_BYTES, UnsafeUrlError, assertPublicHttpUrl } from "./ssrf.guard.js";

export interface PageRead {
  url: string;
  title: string;
  text: string;
  source: "jina" | "direct";
}

const decodeEntities = (text: string): string =>
  text
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'");

/** Extracción simple y sin dependencias para HTML estático (Jina/Trafilatura son el primer intento). */
export const htmlToText = (html: string): string => {
  const withoutNoise = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(withoutNoise)
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, MAX_FETCH_BYTES);
};

const readThroughJina = async (url: URL): Promise<string | null> => {
  if (process.env.JINA_READER === "off") return null;
  try {
    const target = new URL(`https://r.jina.ai/${url.toString()}`);
    const response = await fetch(target, {
      headers: { Accept: "text/plain", "X-Robots-Txt": "true" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    const text = await response.text();
    return text.length > 200 ? text.slice(0, MAX_FETCH_BYTES) : null;
  } catch {
    return null;
  }
};

const readDirect = async (url: URL): Promise<string> => {
  const response = await fetch(url, {
    headers: { "User-Agent": "junxef-web-reader/0.1", Accept: "text/html,text/plain" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`La página respondió ${response.status}`);
  const contentType = response.headers.get("content-type") ?? "";
  const body = await response.text();
  return contentType.includes("html") ? htmlToText(body) : body.slice(0, MAX_FETCH_BYTES);
};

/** Lee una URL pública y devuelve texto limpio. Nunca sigue redirecciones a hosts privados. */
export const readPage = async (input: string): Promise<PageRead> => {
  const url = assertPublicHttpUrl(input);
  const jinaText = await readThroughJina(url);
  if (jinaText) {
    return { url: url.toString(), title: url.hostname, text: jinaText, source: "jina" };
  }
  const text = await readDirect(url);
  if (!text.trim()) throw new UnsafeUrlError("La página no devolvió contenido útil");
  return { url: url.toString(), title: url.hostname, text, source: "direct" };
};
