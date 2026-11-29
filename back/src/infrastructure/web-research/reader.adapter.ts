import { MAX_FETCH_BYTES, UnsafeUrlError, assertPublicHttpUrl } from "./ssrf.guard.js";

export interface PageRead {
  url: string;
  title: string;
  text: string;
  source: "jina" | "direct";
}

const USER_AGENT = "junxef-web-reader/0.1";
const FETCH_TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const readerHeaders = (accept: string): Record<string, string> => ({
  "User-Agent": USER_AGENT,
  Accept: accept,
});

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

/** Lee como máximo MAX_FETCH_BYTES del cuerpo, sin acumular respuestas sin límite. */
const readLimitedBody = async (response: Response): Promise<string> => {
  const body = response.body;
  if (!body) return (await response.text()).slice(0, MAX_FETCH_BYTES);

  const reader = body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    while (bytes < MAX_FETCH_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      const remaining = MAX_FETCH_BYTES - bytes;
      const chunk = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      bytes += chunk.byteLength;
      text += decoder.decode(chunk, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  return text + decoder.decode();
};

/** Jina sólo se usa si se activa explícitamente: por defecto, una sola API externa (OpenRouter). */
const readThroughJina = async (url: URL): Promise<string | null> => {
  if (process.env.JINA_READER !== "on") return null;
  try {
    const target = new URL(`https://r.jina.ai/${url.toString()}`);
    const response = await fetch(target, {
      headers: { ...readerHeaders("text/plain"), "X-Robots-Txt": "true" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const text = await readLimitedBody(response);
    return text.length > 200 ? text.slice(0, MAX_FETCH_BYTES) : null;
  } catch {
    return null;
  }
};

/**
 * Descarga directa sin seguir redirecciones automáticamente: cada `Location`
 * se resuelve contra la URL actual y se vuelve a validar con el guard antes de
 * hacer la siguiente petición. Un salto a un host privado falla con UnsafeUrlError.
 */
const readDirect = async (url: URL): Promise<string> => {
  let current = url;
  for (let redirects = 0; ; redirects += 1) {
    const response = await fetch(current, {
      headers: readerHeaders("text/html,text/plain"),
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (REDIRECT_STATUSES.has(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new UnsafeUrlError("Redirección sin destino");
      if (redirects >= MAX_REDIRECTS) throw new UnsafeUrlError("Demasiadas redirecciones");
      let next: URL;
      try {
        next = new URL(location, current);
      } catch {
        throw new UnsafeUrlError("Destino de redirección inválido");
      }
      // Cada destino se revalida: ni siquiera un 302 a 127.0.0.1 se sigue.
      current = assertPublicHttpUrl(next.toString());
      await response.body?.cancel().catch(() => undefined);
      continue;
    }

    if (!response.ok) throw new Error(`La página respondió ${response.status}`);
    const contentType = response.headers.get("content-type") ?? "";
    const body = await readLimitedBody(response);
    return contentType.includes("html") ? htmlToText(body) : body;
  }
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
