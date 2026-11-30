export const DEFAULT_CORS_ORIGIN = "http://localhost:5173";

export function parseCorsOrigin(value: string | undefined, fallback = DEFAULT_CORS_ORIGIN): string[] {
  const source = (value ?? fallback).trim() || fallback;
  const origins: string[] = [];

  for (const item of source.split(",")) {
    const candidate = item.trim();
    if (!candidate || candidate === "*" || candidate.toLowerCase() === "null") continue;
    let url: URL;
    try {
      url = new URL(candidate);
    } catch {
      continue;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") continue;
    if (url.username || url.password) continue;
    if (url.pathname !== "/" || url.search || url.hash) continue;
    if (url.origin === candidate || `${url.origin}/` === candidate) origins.push(url.origin);
  }

  return [...new Set(origins)];
}
