/**
 * Defensive URL validation for content fetched on behalf of the agent.
 * SearXNG itself is a trusted internal endpoint and is configured separately;
 * every URL that comes from a search result or the model goes through here.
 */
export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

const BLOCKED_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "0.0.0.0"]);

const PRIVATE_RANGES = [
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^127\./,
  /^100\.64\./,
];

export const MAX_FETCH_BYTES = 512_000;

export const assertPublicHttpUrl = (input: string): URL => {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new UnsafeUrlError("URL inválida");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UnsafeUrlError(`Protocolo no permitido: ${url.protocol}`);
  }
  const host = url.hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(host) || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new UnsafeUrlError("Host privado no permitido");
  }
  if (PRIVATE_RANGES.some((pattern) => pattern.test(host))) {
    throw new UnsafeUrlError("Rango de red privada no permitido");
  }
  if (url.username || url.password) {
    throw new UnsafeUrlError("Credenciales en URL no permitidas");
  }
  return url;
};

export const isSafeResultUrl = (input: string): boolean => {
  try {
    assertPublicHttpUrl(input);
    return true;
  } catch {
    return false;
  }
};
