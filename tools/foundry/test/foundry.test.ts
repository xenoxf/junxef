import { describe, expect, it } from "vitest";
import { opencodeMcpConfig, parseBlueprint, parseCapability } from "../src/capabilities.js";
import { buildWaves } from "../src/graph.js";
import type { Task } from "../src/types.js";

const task = (id: string, owns: string[], dependsOn: string[] = []): Task => ({
  id,
  goal: id,
  blueprint: "builder",
  owns,
  dependsOn,
  acceptance: [],
});

describe("capabilities", () => {
  it("parsea un manifiesto MCP y genera configuración de OpenCode", () => {
    const capability = parseCapability(
      { id: "searxng", kind: "mcp", plane: "both", source: "mcp-searxng", command: "npx", env: { SEARXNG_URL: "http://127.0.0.1:8888" } },
      "web-search.json",
    );
    expect(capability.enabled).toBe(true);
    const config = opencodeMcpConfig([capability]) as { mcpServers: Record<string, { command: string; args: string[] }> };
    expect(config.mcpServers.searxng?.command).toBe("npx");
    expect(config.mcpServers.searxng?.args).toEqual(["-y", "mcp-searxng"]);
  });

  it("respeta URLs hosted y excluye capacidades solo de app", () => {
    const hosted = parseCapability({ id: "exa", kind: "mcp", plane: "both", source: "exa", url: "https://mcp.exa.ai/mcp" }, "exa.json");
    const appOnly = parseCapability({ id: "plot", kind: "tool", plane: "app-agent", source: "x" }, "plot.json");
    const config = opencodeMcpConfig([hosted, appOnly]) as { mcpServers: Record<string, unknown> };
    expect(config.mcpServers.exa).toEqual({ type: "http", url: "https://mcp.exa.ai/mcp" });
    expect(config.mcpServers.plot).toBeUndefined();
  });

  it("rechaza manifiestos incompletos", () => {
    expect(() => parseCapability({ id: "x", kind: "wat" }, "bad.json")).toThrow();
    expect(() => parseBlueprint({}, "bad.json")).toThrow();
  });
});

describe("grafo de tareas", () => {
  it("calcula oleadas topológicas", () => {
    const result = buildWaves([
      task("a", ["docs/**"]),
      task("b", ["back/**"], ["a"]),
      task("c", ["front/**"], ["b"]),
    ]);
    expect(result.errors).toEqual([]);
    expect(result.waves.map((wave) => wave.taskIds)).toEqual([["a"], ["b"], ["c"]]);
  });

  it("detecta solapamiento de propiedad entre tareas concurrentes", () => {
    const result = buildWaves([task("a", ["back/src/**"]), task("b", ["back/src/**"])]);
    expect(result.errors.some((error) => error.includes("Conflicto de propiedad"))).toBe(true);
  });

  it("permite propiedad solapada cuando hay dependencia", () => {
    const result = buildWaves([task("a", ["back/src/**"]), task("b", ["back/src/**"], ["a"])]);
    expect(result.errors).toEqual([]);
  });

  it("detecta ciclos", () => {
    const result = buildWaves([task("a", [], ["b"]), task("b", [], ["a"])]);
    expect(result.waves).toEqual([]);
    expect(result.errors.some((error) => error.includes("Ciclo"))).toBe(true);
  });
});
