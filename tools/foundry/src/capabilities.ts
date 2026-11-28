import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Blueprint, Capability } from "./types.js";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const stringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

export const parseCapability = (raw: unknown, fallbackSource: string): Capability => {
  if (!isRecord(raw)) throw new Error(`Manifiesto de capacidad inválido: ${fallbackSource}`);
  const id = raw.id;
  const kind = raw.kind;
  const plane = raw.plane ?? "both";
  if (typeof id !== "string" || typeof kind !== "string") {
    throw new Error(`Manifiesto incompleto: ${fallbackSource}`);
  }
  if (!["skill", "mcp", "tool", "model", "memory"].includes(kind)) {
    throw new Error(`Kind desconocido "${kind}" en ${fallbackSource}`);
  }
  if (!["app-agent", "dev-agent", "both"].includes(String(plane))) {
    throw new Error(`Plane desconocido "${plane}" en ${fallbackSource}`);
  }
  const env = isRecord(raw.env)
    ? Object.fromEntries(
        Object.entries(raw.env).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
      )
    : undefined;
  return {
    id,
    kind: kind as Capability["kind"],
    plane: plane as Capability["plane"],
    description: typeof raw.description === "string" ? raw.description : id,
    source: typeof raw.source === "string" ? raw.source : fallbackSource,
    command: typeof raw.command === "string" ? raw.command : undefined,
    permissions: stringList(raw.permissions),
    env,
    url: typeof raw.url === "string" ? raw.url : undefined,
    enabled: raw.enabled !== false,
  };
};

export const parseBlueprint = (raw: unknown, fallbackSource: string): Blueprint => {
  if (!isRecord(raw)) throw new Error(`Blueprint inválido: ${fallbackSource}`);
  const id = raw.id;
  if (typeof id !== "string") throw new Error(`Blueprint sin id: ${fallbackSource}`);
  const limits = isRecord(raw.limits) ? raw.limits : {};
  const risk = typeof raw.risk === "string" && ["low", "medium", "high"].includes(raw.risk) ? raw.risk : "medium";
  return {
    id,
    description: typeof raw.description === "string" ? raw.description : id,
    agent: typeof raw.agent === "string" ? raw.agent : undefined,
    model: typeof raw.model === "string" ? raw.model : undefined,
    capabilities: stringList(raw.capabilities),
    prompt: typeof raw.prompt === "string" ? raw.prompt : "",
    limits: {
      maxParallel: typeof limits.maxParallel === "number" ? limits.maxParallel : 2,
      timeoutMs: typeof limits.timeoutMs === "number" ? limits.timeoutMs : undefined,
      maxTokens: typeof limits.maxTokens === "number" ? limits.maxTokens : undefined,
    },
    risk: risk as Blueprint["risk"],
  };
};

const loadJsonDir = async (dir: string): Promise<unknown[]> => {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  const files = names.filter((name) => name.endsWith(".json")).sort();
  const result: unknown[] = [];
  for (const name of files) {
    const path = join(dir, name);
    result.push(JSON.parse(await readFile(path, "utf8")) as unknown);
  }
  return result;
};

export const loadCapabilities = async (root: string): Promise<Capability[]> => {
  const dir = join(root, "manifests");
  const raws = await loadJsonDir(dir);
  return raws.map((raw, index) => parseCapability(raw, join(dir, `manifest-${index}.json`)));
};

export const loadBlueprints = async (root: string): Promise<Blueprint[]> => {
  const dir = join(root, "blueprints");
  const raws = await loadJsonDir(dir);
  return raws.map((raw, index) => parseBlueprint(raw, join(dir, `blueprint-${index}.json`)));
};

/** Genera el fragmento de configuración MCP para los agentes de desarrollo. */
export const opencodeMcpConfig = (capabilities: Capability[]): Record<string, unknown> => {
  const servers: Record<string, unknown> = {};
  for (const capability of capabilities) {
    if (capability.kind !== "mcp" || !capability.enabled || capability.plane === "app-agent") continue;
    if (capability.url) servers[capability.id] = { type: "http", url: capability.url };
    else {
      const command = capability.command ?? "npx";
      const args = command === "npx" ? ["-y", capability.source] : [capability.source];
      servers[capability.id] = { command, args, env: capability.env ?? {} };
    }
  }
  return { mcpServers: servers };
};

/** Genera el manifiesto de herramientas que el adaptador de la app debe registrar. */
export const appToolManifest = (capabilities: Capability[]): Array<Record<string, unknown>> =>
  capabilities
    .filter((capability) => capability.enabled && capability.plane !== "dev-agent" && capability.kind === "tool")
    .map((capability) => ({
      id: capability.id,
      source: capability.source,
      permissions: capability.permissions ?? [],
    }));

export const writeGeneratedConfig = async (root: string, capabilities: Capability[]): Promise<string[]> => {
  const dir = join(root, "generated");
  await mkdir(dir, { recursive: true });
  const mcpPath = join(dir, "opencode-mcp.json");
  const toolsPath = join(dir, "app-tools.json");
  await writeFile(mcpPath, `${JSON.stringify(opencodeMcpConfig(capabilities), null, 2)}\n`, "utf8");
  await writeFile(toolsPath, `${JSON.stringify(appToolManifest(capabilities), null, 2)}\n`, "utf8");
  return [mcpPath, toolsPath];
};
