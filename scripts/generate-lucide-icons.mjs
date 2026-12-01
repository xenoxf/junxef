#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const iconsDir = resolve(root, "front/node_modules/lucide-react/dist/esm/icons");
const target = resolve(root, "shared/src/lucide-icons.ts");

const names = [
  "activity",
  "alert-circle",
  "alert-triangle",
  "arrow-right",
  "arrow-up-right",
  "atom",
  "audio-waveform",
  "award",
  "battery",
  "book-open",
  "box",
  "brain",
  "calculator",
  "calendar",
  "camera",
  "chart-line",
  "chart-spline",
  "check",
  "circle",
  "circle-check-big",
  "circle-dot",
  "clock",
  "columns-2",
  "compass",
  "component",
  "diamond",
  "divide",
  "download",
  "droplet",
  "equal",
  "eraser",
  "external-link",
  "flag",
  "flame",
  "flask-conical",
  "focus",
  "function-square",
  "git-branch",
  "git-compare",
  "globe",
  "graduation-cap",
  "grid-3x3",
  "group",
  "heart",
  "help-circle",
  "hexagon",
  "image",
  "infinity",
  "info",
  "key",
  "layers",
  "leaf",
  "lightbulb",
  "link",
  "list-checks",
  "list-ordered",
  "lock",
  "mail",
  "map-pin",
  "medal",
  "message-circle",
  "microscope",
  "minus",
  "moon",
  "move-up-right",
  "palette",
  "pause",
  "pen-tool",
  "pencil",
  "percent",
  "phone",
  "pi",
  "play",
  "plus",
  "puzzle",
  "quote",
  "radical",
  "refresh-cw",
  "ruler",
  "scale",
  "scan",
  "search",
  "shapes",
  "shield",
  "sigma",
  "sparkles",
  "spline",
  "square",
  "star",
  "sun",
  "target",
  "thermometer",
  "trash-2",
  "triangle",
  "trophy",
  "type",
  "unlock",
  "upload",
  "volume-2",
  "waves",
  "weight",
  "wind",
  "x",
  "zap",
];

const number = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const pointsPath = (points, close) => {
  const pairs = String(points ?? "")
    .trim()
    .split(/\s+/)
    .map(Number);
  if (pairs.length < 2) return "";
  const [x, y, ...rest] = pairs;
  const segments = [];
  for (let index = 0; index + 1 < rest.length; index += 2) {
    segments.push(`L${rest[index]} ${rest[index + 1]}`);
  }
  return `M${x} ${y}${segments.join("")}${close ? "Z" : ""}`;
};

const roundedRect = (x, y, width, height, radius) => {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  if (r === 0) return `M${x} ${y}h${width}v${height}h${-width}Z`;
  return [
    `M${x + r} ${y}`,
    `h${width - 2 * r}`,
    `a${r} ${r} 0 0 1 ${r} ${r}`,
    `v${height - 2 * r}`,
    `a${r} ${r} 0 0 1 ${-r} ${r}`,
    `h${-(width - 2 * r)}`,
    `a${r} ${r} 0 0 1 ${-r} ${-r}`,
    `v${-(height - 2 * r)}`,
    `a${r} ${r} 0 0 1 ${r} ${-r}`,
    "Z",
  ].join("");
};

const pathFor = (node) => {
  const [tag, attributes, children] = node;
  const attrs = attributes ?? {};
  switch (tag) {
    case "path":
      return String(attrs.d ?? "");
    case "line":
      return `M${number(attrs.x1)} ${number(attrs.y1)}L${number(attrs.x2)} ${number(attrs.y2)}`;
    case "circle": {
      const cx = number(attrs.cx);
      const cy = number(attrs.cy);
      const r = number(attrs.r);
      return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
    }
    case "ellipse": {
      const cx = number(attrs.cx);
      const cy = number(attrs.cy);
      const rx = number(attrs.rx);
      const ry = number(attrs.ry);
      return `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0`;
    }
    case "rect": {
      const x = number(attrs.x);
      const y = number(attrs.y);
      const width = number(attrs.width);
      const height = number(attrs.height);
      const radius = number(attrs.rx, number(attrs.ry, 0));
      return roundedRect(x, y, width, height, radius);
    }
    case "polyline":
      return pointsPath(attrs.points, false);
    case "polygon":
      return pointsPath(attrs.points, true);
    case "g":
      return (children ?? []).map(pathFor).filter(Boolean).join(" ");
    default:
      return "";
  }
};

const iconDataOf = (name, seen = new Set()) => {
  if (seen.has(name)) throw new Error(`Circular icon alias ${name}`);
  seen.add(name);
  const source = readFileSync(resolve(iconsDir, `${name}.mjs`), "utf8");
  const marker = source.indexOf("const __iconData = ");
  if (marker < 0) {
    const alias = source.match(/export \{ default \} from '\.\/(.+?)\.mjs'/);
    if (!alias) throw new Error(`No icon data in ${name}`);
    return iconDataOf(alias[1], seen);
  }
  const open = source.indexOf("{", marker);
  let depth = 0;
  let close = -1;
  for (let index = open; index < source.length; index += 1) {
    const char = source[index];
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        close = index + 1;
        break;
      }
    }
  }
  if (close < 0) throw new Error(`Unbalanced icon data in ${name}`);
  return Function(`return (${source.slice(open, close)})`)();
};

const entries = names.map((name) => {
  const data = iconDataOf(name);
  const d = (data.node ?? []).map(pathFor).filter(Boolean).join(" ");
  if (!d) throw new Error(`Empty path for ${name}`);
  return `  ${JSON.stringify(name)}: ${JSON.stringify(d)},`;
});

const output = [
  `export const LUCIDE_SOURCE = "https://lucide.dev" as const;`,
  `export const LUCIDE_VERSION = "1.83.0" as const;`,
  `export const LUCIDE_LICENSE = "ISC" as const;`,
  ``,
  `export const LUCIDE_ICON_NAMES = [`,
  ...names.map((name) => `  ${JSON.stringify(name)},`),
  `] as const;`,
  `export type LucideIconName = (typeof LUCIDE_ICON_NAMES)[number];`,
  ``,
  `export const LUCIDE_ICONS: Record<LucideIconName, string> = {`,
  ...entries,
  `};`,
  ``,
  `export function isLucideIconName(value: unknown): value is LucideIconName {`,
  `  return typeof value === "string" && Object.hasOwn(LUCIDE_ICONS, value);`,
  `}`,
  ``,
  `export function lucideIconPath(name: LucideIconName): string {`,
  `  return LUCIDE_ICONS[name];`,
  `}`,
  ``,
].join("\n");

writeFileSync(target, output, "utf8");
process.stdout.write(`Wrote ${names.length} icons to ${target}\n`);
