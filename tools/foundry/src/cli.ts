#!/usr/bin/env node
import { existsSync } from "node:fs";
import { join } from "node:path";
import { loadBlueprints, loadCapabilities, writeGeneratedConfig } from "./capabilities.js";
import { buildWaves, taskPrompt } from "./graph.js";
import { dispatchTask } from "./runner.js";
import { openStore } from "./store.js";
import type { Task } from "./types.js";

const toolRoot = new URL("..", import.meta.url).pathname.replace(/\/$/, "");

const findRepoRoot = (start: string): string => {
  let current = start;
  for (let i = 0; i < 10; i++) {
    if (existsSync(join(current, ".git"))) return current;
    const parent = join(current, "..");
    if (parent === current) break;
    current = parent;
  }
  return start;
};

const parseFlags = (args: string[]): { flags: Set<string>; positional: string[] } => {
  const flags = new Set<string>();
  const positional: string[] = [];
  for (const arg of args) {
    if (arg.startsWith("--")) flags.add(arg.slice(2));
    else positional.push(arg);
  }
  return { flags, positional };
};

const starterTasks = (goal: string): Task[] => [
  {
    id: "research",
    goal: `Investiga y propón cómo resolver: ${goal}`,
    blueprint: "researcher",
    owns: [".foundry/research/**"],
    dependsOn: [],
    acceptance: ["Plan escrito con decisiones y fuentes", "Sin cambios en código de producto"],
    risk: "low",
    mode: "parallel",
  },
  {
    id: "build",
    goal: `Implementa: ${goal}`,
    blueprint: "builder",
    owns: ["back/src/**", "shared/src/**", "front/src/**", "tools/foundry/src/**"],
    dependsOn: ["research"],
    acceptance: ["pnpm typecheck en verde", "pnpm test en verde", "Diff limitado a la propiedad declarada"],
    risk: "medium",
    mode: "relay",
  },
  {
    id: "review",
    goal: `Revisa el diff de build y reporta hallazgos: ${goal}`,
    blueprint: "reviewer",
    owns: [],
    dependsOn: ["build"],
    acceptance: ["Review estructurado con MUST/SHOULD/CONSIDER", "Sin cambios en archivos revisados"],
    risk: "low",
    mode: "relay",
  },
  {
    id: "docs",
    goal: `Documenta el cambio: ${goal}`,
    blueprint: "docs",
    owns: ["docs/**"],
    dependsOn: [],
    acceptance: ["Docs y ADR actualizados", "Enlaces válidos"],
    risk: "low",
    mode: "parallel",
  },
];

const main = async (): Promise<void> => {
  const [command, ...rest] = process.argv.slice(2);
  const { flags, positional } = parseFlags(rest);
  const repoRoot = findRepoRoot(process.cwd());
  const capabilities = await loadCapabilities(toolRoot);
  const blueprints = await loadBlueprints(toolRoot);

  switch (command) {
    case "init": {
      const store = await openStore(repoRoot, positional[0]);
      store.state.capabilities = capabilities;
      store.state.blueprints = blueprints;
      store.emit("state.saved", `Foundry inicializada: ${capabilities.length} capacidades, ${blueprints.length} blueprints`);
      await store.save();
      console.log(`Foundry init → ${store.path}`);
      console.log(`Capacidades: ${capabilities.map((capability) => capability.id).join(", ")}`);
      console.log(`Blueprints: ${blueprints.map((blueprint) => blueprint.id).join(", ")}`);
      return;
    }
    case "capabilities": {
      for (const capability of capabilities) {
        console.log(`${capability.id.padEnd(18)} ${capability.kind.padEnd(6)} ${capability.plane.padEnd(10)} ${capability.description}`);
      }
      return;
    }
    case "blueprints": {
      for (const blueprint of blueprints) {
        console.log(`${blueprint.id.padEnd(14)} ${blueprint.agent ?? "general"}  riesgo=${blueprint.risk}  poderes=${blueprint.capabilities.join(",")}`);
      }
      return;
    }
    case "install": {
      const files = await writeGeneratedConfig(toolRoot, capabilities);
      console.log(`Config generada:\n- ${files.join("\n- ")}`);
      console.log("Copia mcpServers en tu opencode.json y registra app-tools.json en el adaptador de la app.");
      return;
    }
    case "plan": {
      const goal = positional.join(" ");
      if (!goal) throw new Error("Uso: foundry plan <objetivo>");
      const store = await openStore(repoRoot, goal.slice(0, 60));
      store.state.capabilities = capabilities;
      store.state.blueprints = blueprints;
      store.state.tasks = starterTasks(goal);
      for (const task of store.state.tasks) store.emit("task.planned", task.goal, { taskId: task.id });
      await store.save();
      const { waves, errors } = buildWaves(store.state.tasks);
      console.log(`Misión: ${store.state.mission}`);
      for (const error of errors) console.error(`ERROR: ${error}`);
      for (const wave of waves) console.log(`Oleada ${wave.index}: ${wave.taskIds.join(", ")}`);
      return;
    }
    case "waves": {
      const store = await openStore(repoRoot);
      const { waves, errors } = buildWaves(store.state.tasks);
      for (const error of errors) console.error(`ERROR: ${error}`);
      for (const wave of waves) console.log(`Oleada ${wave.index}: ${wave.taskIds.join(", ")}`);
      return;
    }
    case "prompt": {
      const store = await openStore(repoRoot);
      const task = store.state.tasks.find((item) => item.id === positional[0]);
      if (!task) throw new Error(`Tarea no encontrada: ${positional[0] ?? "(sin id)"}`);
      console.log(taskPrompt(task, []));
      return;
    }
    case "run": {
      const store = await openStore(repoRoot);
      if (store.state.tasks.length === 0) throw new Error("No hay tareas. Ejecuta primero: foundry plan <objetivo>");
      const { waves, errors } = buildWaves(store.state.tasks);
      if (errors.length > 0) throw new Error(errors.join("\n"));
      const waveIndex = flags.has("wave") ? Number(positional[0] ?? 0) : 0;
      const wave = waves[waveIndex];
      if (!wave) throw new Error(`No existe la oleada ${waveIndex}`);
      const options = {
        cwd: repoRoot,
        execute: flags.has("execute"),
        approveAll: flags.has("approve"),
        modelOverride: undefined as string | undefined,
      };
      for (const taskId of wave.taskIds) {
        const task = store.state.tasks.find((item) => item.id === taskId)!;
        const blueprint = store.state.blueprints.find((item) => item.id === task.blueprint);
        if (!blueprint) throw new Error(`Blueprint inexistente: ${task.blueprint}`);
        if (blueprint.limits.maxParallel < 1 && options.execute) continue;
        const sessionId = `ses_foundry_${taskId}_${Date.now().toString(36)}`;
        const run = await dispatchTask(task, blueprint, sessionId, options);
        store.state.runs.push(run);
        store.emit(
          run.status === "done" ? "task.done" : run.status === "failed" ? "task.failed" : "gate.requested",
          `${taskId}: ${run.status} — ${run.command}`,
          { taskId, runId: run.id },
        );
        console.log(`[${taskId}] ${run.status} riesgo=${run.risk}`);
        console.log(`  $ ${run.command}`);
        if (run.output) console.log(`  salida: ${run.output.slice(-500)}`);
      }
      await store.save();
      return;
    }
    case "status": {
      const store = await openStore(repoRoot);
      console.log(`Misión: ${store.state.mission}`);
      console.log(`Tareas: ${store.state.tasks.length} · Runs: ${store.state.runs.length} · Eventos: ${store.state.events.length}`);
      for (const run of store.state.runs.slice(-10)) {
        console.log(`${run.taskId.padEnd(12)} ${run.status.padEnd(9)} ${run.risk.padEnd(6)} ${run.sessionId}`);
      }
      return;
    }
    case "review": {
      const store = await openStore(repoRoot);
      const task = store.state.tasks.find((item) => item.id === positional[0]);
      if (!task) throw new Error(`Tarea no encontrada: ${positional[0] ?? "(sin id)"}`);
      console.log(`HANDOFF esperado de ${task.id}`);
      for (const item of task.acceptance) console.log(`- [ ] ${item}`);
      console.log("El reviewer debe devolver: taskId, summary, artifacts, decisions, openQuestions, tests, risks.");
      return;
    }
    default:
      console.log(`Foundry — control de misiones

Comandos:
  init [mision]        Inicializa estado local
  capabilities        Lista poderes instalables
  blueprints          Lista perfiles de agente
  install             Genera configs MCP y de herramientas para la app
  plan <objetivo>     Crea un DAG de tareas con dueños de archivo
  waves               Muestra oleadas y conflictos de propiedad
  prompt <tarea>      Imprime el prompt exacto de una tarea
  run [--execute] [--approve] [--wave N]
                      Despacha una oleada (dry-run por defecto)
  status              Estado de la misión
  review <tarea>      Checklist de aceptación / handoff
`);
  }
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
