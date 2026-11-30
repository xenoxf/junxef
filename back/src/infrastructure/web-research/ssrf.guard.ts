import { isIP } from "node:net";

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

export const MAX_FETCH_BYTES = 512_000;

type IPv6Groups = [number, number, number, number, number, number, number, number];

const BLOCKED_HOST_SUFFIXES = ["localhost", "local", "internal", "home.arpa", "test", "invalid"];

const NON_GLOBAL_IPV4: ReadonlyArray<readonly [string, number]> = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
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
    const zone = host.indexOf("%");
    if (zone !== -1) host = host.slice(0, zone);
  }
  return host.replace(/\.+$/, "");
};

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

const embeddedIPv4 = (groups: IPv6Groups): string | null => {
  const allZero = groups.slice(0, 6).every((group) => group === 0);
  if (!allZero) return null;
  const [high, low] = [groups[6] as number, groups[7] as number];
  return `${high >>> 8}.${high & 255}.${low >>> 8}.${low & 255}`;
};

const isGlobalIPv6 = (groups: IPv6Groups): boolean => {
  const embedded = embeddedIPv4(groups);
  if (embedded) return isGlobalIPv4(embedded);

  const first = groups[0] as number;
  const second = groups[1] as number;
  if ((first & 0xe000) !== 0x2000) return false;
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
