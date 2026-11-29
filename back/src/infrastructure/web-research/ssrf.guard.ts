import { isIP } from "node:net";

/**
 * Defensive URL validation for content fetched on behalf of the agent.
 * SearXNG itself is a trusted internal endpoint and is configured separately;
 * every URL that comes from a search result or the model goes through here.
 *
 * This validation is deliberately textual (no DNS resolution), so it cannot
 * stop DNS rebinding on its own. It does, however, reject every textual way of
 * spelling a non-global IP address, including the numeric IPv4 forms that the
 * URL parser normally canonicalises for us.
 */
export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

export const MAX_FETCH_BYTES = 512_000;

type IPv6Groups = [number, number, number, number, number, number, number, number];

const BLOCKED_HOST_SUFFIXES = ["localhost", "local", "internal", "home.arpa", "test", "invalid"];

/** [red base, prefijo] de rangos IPv4 que no son de uso global. */
const NON_GLOBAL_IPV4: ReadonlyArray<readonly [string, number]> = [
  ["0.0.0.0", 8], // esta red
  ["10.0.0.0", 8], // privado
  ["100.64.0.0", 10], // CGNAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local (incluye metadata 169.254.169.254)
  ["172.16.0.0", 12], // privado
  ["192.0.0.0", 24], // asignaciones IETF
  ["192.0.2.0", 24], // documentación
  ["192.168.0.0", 16], // privado
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // documentación
  ["203.0.113.0", 24], // documentación
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reservado (incluye 255.255.255.255)
];

const ipv4ToInt = (ip: string): number =>
  ip.split(".").reduce((acc, part) => ((acc << 8) | Number(part)) >>> 0, 0) >>> 0;

const prefixMask = (prefix: number): number => (prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0);

const isGlobalIPv4 = (ip: string): boolean => {
  const value = ipv4ToInt(ip);
  return !NON_GLOBAL_IPV4.some(([base, prefix]) => {
    const mask = prefixMask(prefix);
    return (value & mask) === (ipv4ToInt(base) & mask);
  });
};

/** Normaliza minúsculas, brackets de IPv6, escapes percentuales, zone id y punto final. */
const normalizeHostname = (raw: string): string => {
  let host = raw.trim().toLowerCase();
  if (host.startsWith("[") && host.endsWith("]")) host = host.slice(1, -1);
  for (let pass = 0; pass < 3; pass += 1) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(host);
    } catch {
      break;
    }
    if (decoded === host) break;
    host = decoded.toLowerCase();
  }
  if (host.includes(":")) {
    // Sólo los literales IPv6 pueden llevar zone id (%eth0).
    const zone = host.indexOf("%");
    if (zone !== -1) host = host.slice(0, zone);
  }
  return host.replace(/\.+$/, "");
};

/** Parte numérica de una IPv4 escrita en decimal, octal o hexadecimal. */
const parseIPv4Number = (part: string): number | null => {
  let value: number;
  if (/^0[xX][0-9a-f]+$/.test(part)) value = Number.parseInt(part.slice(2), 16);
  else if (/^0[oO][0-7]+$/.test(part)) value = Number.parseInt(part.slice(2), 8);
  else if (/^0[bB][01]+$/.test(part)) value = Number.parseInt(part.slice(2), 2);
  else if (/^0[0-7]+$/.test(part)) value = Number.parseInt(part, 8);
  else if (/^\d+$/.test(part)) value = Number.parseInt(part, 10);
  else return null;
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
};

/**
 * Convierte las formas alternativas de IPv4 (`2130706433`, `0177.0.0.1`,
 * `0x7f000001`, `127.1`, ...) a notación punteada, siguiendo la regla de que
 * sólo el último componente puede absorber los bytes restantes.
 */
const numericIPv4ToDotted = (host: string): string | null => {
  if (!/^[0-9a-fx.]+$/i.test(host) || host.includes("..")) return null;
  const parts = host.split(".");
  if (parts.length < 1 || parts.length > 4) return null;
  const numbers = parts.map(parseIPv4Number);
  if (numbers.some((n) => n === null)) return null;
  const lastIndex = numbers.length - 1;
  for (let i = 0; i < lastIndex; i += 1) {
    if ((numbers[i] as number) > 255) return null;
  }
  const last = numbers[lastIndex] as number;
  if (last >= 256 ** (5 - numbers.length)) return null;
  let value = last;
  for (let i = 0; i < lastIndex; i += 1) value += (numbers[i] as number) * 256 ** (3 - i);
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join(".");
};

/** Reemplaza una IPv4 incrustada al final de una IPv6 por sus dos grupos hex. */
const expandEmbeddedIPv4 = (host: string): string => {
  const match = host.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (!match?.[1]) return host;
  const parts = match[1].split(".").map(Number);
  if (parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return host;
  const [a, b, c, d] = parts as [number, number, number, number];
  const tail = [((a as number) << 8) | (b as number), ((c as number) << 8) | (d as number)]
    .map((group) => group.toString(16))
    .join(":");
  return `${host.slice(0, -match[1].length)}${tail}`;
};

const parseIPv6Groups = (host: string): IPv6Groups | null => {
  const normalized = expandEmbeddedIPv4(host);
  if (!normalized.includes(":")) return null;
  const marker = normalized.indexOf("::");
  if (marker !== -1 && normalized.indexOf("::", marker + 2) !== -1) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const groups: number[] = [];
    for (const group of side.split(":")) {
      if (!/^[0-9a-f]{1,4}$/i.test(group)) return null;
      groups.push(Number.parseInt(group, 16));
    }
    return groups;
  };

  let groups: number[];
  if (marker !== -1) {
    const left = parseSide(normalized.slice(0, marker));
    const right = parseSide(normalized.slice(marker + 2));
    if (!left || !right) return null;
    const missing = 8 - left.length - right.length;
    if (missing < 1) return null;
    groups = [...left, ...Array<number>(missing).fill(0), ...right];
  } else {
    const parsed = parseSide(normalized);
    if (!parsed || parsed.length !== 8) return null;
    groups = parsed;
  }
  if (groups.length !== 8 || groups.some((group) => group < 0 || group > 0xffff)) return null;
  return groups as IPv6Groups;
};

/** IPv4-mapped (`::ffff:a.b.c.d`) e IPv4-compatible (`::a.b.c.d`): se evalúa la IPv4. */
const embeddedIPv4 = (groups: IPv6Groups): string | null => {
  const allZero = groups.slice(0, 6).every((group) => group === 0);
  if (!allZero) return null;
  const [high, low] = [groups[6] as number, groups[7] as number];
  return `${high >>> 8}.${high & 255}.${low >>> 8}.${low & 255}`;
};

const isGlobalIPv6 = (groups: IPv6Groups): boolean => {
  const embedded = embeddedIPv4(groups);
  if (embedded) return isGlobalIPv4(embedded);

  // Sólo unicast global 2000::/3; queda fuera ::/96, ::ffff/96, fc00::/7,
  // fe80::/10, ff00::/8, 64:ff9b::/96 (NAT64), etc.
  const first = groups[0] as number;
  const second = groups[1] as number;
  if ((first & 0xe000) !== 0x2000) return false;
  // 2001::/23 (asignaciones de protocolo, incl. Teredo), documentación y 6to4.
  if (first === 0x2001 && (second & 0xfe00) === 0) return false;
  if (first === 0x2001 && second === 0x0db8) return false;
  if (first === 0x2002) return false;
  return true;
};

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
  if (url.username || url.password) {
    throw new UnsafeUrlError("Credenciales en URL no permitidas");
  }

  const host = normalizeHostname(url.hostname);
  if (host.includes("%")) throw new UnsafeUrlError("Host con caracteres no permitidos");
  if (!host || BLOCKED_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))) {
    throw new UnsafeUrlError("Host privado no permitido");
  }

  const version = isIP(host);
  if (version === 4) {
    if (!isGlobalIPv4(host)) throw new UnsafeUrlError("Rango de red privada no permitido");
  } else if (version === 6) {
    const groups = parseIPv6Groups(host);
    if (!groups || !isGlobalIPv6(groups)) throw new UnsafeUrlError("IPv6 no global no permitida");
  } else {
    // Defensa en profundidad: si el parseador no canonicalizó la forma numérica.
    const dotted = numericIPv4ToDotted(host);
    if (dotted && !isGlobalIPv4(dotted)) throw new UnsafeUrlError("Rango de red privada no permitido");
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
