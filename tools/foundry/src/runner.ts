import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { Blueprint, Risk, Run, Task } from "./types.js";
import { taskPrompt } from "./graph.js";

export interface DispatchOptions {
  cwd: string;
  execute: boolean;
  approveAll?: boolean;
  handoffs?: string[];
  modelOverride?: string;
}

const gateAllows = (risk: Risk, options: DispatchOptions): boolean => {
  if (!options.execute) return false;
  if (options.approveAll) return true;
  return risk === "low";
};

export const buildCommand = (
  task: Task,
  blueprint: Blueprint,
  sessionId: string,
  options: DispatchOptions,
): { args: string[]; printable: string; risk: Risk } => {
  const risk = task.risk ?? blueprint.risk;
  const args = [
    "run",
    "--session",
    sessionId,
    "--title",
    `foundry:${task.id}`,
    "--agent",
    blueprint.agent ?? "general",
  ];
  const model = options.modelOverride ?? blueprint.model;
  if (model) args.push("--model", model);
  if (risk === "low") args.push("--worktree");
  if (gateAllows(risk, options)) args.push("--auto");
  args.push(taskPrompt(task, options.handoffs ?? []));
  return { args, printable: `opencode ${args.map((part) => (part.includes(" ") ? JSON.stringify(part) : part)).join(" ")}`, risk };
};

export const dispatchTask = async (
  task: Task,
  blueprint: Blueprint,
  sessionId: string,
  options: DispatchOptions,
): Promise<Run> => {
  const { args, printable, risk } = buildCommand(task, blueprint, sessionId, options);
  const run: Run = {
    id: `run_${randomUUID().replaceAll("-", "").slice(0, 12)}`,
    taskId: task.id,
    blueprintId: blueprint.id,
    sessionId,
    status: "planned",
    risk,
    command: printable,
    startedAt: new Date().toISOString(),
  };
  if (!options.execute) {
    run.status = "planned";
    run.output = "Dry-run: comando no ejecutado. Usa --execute (riesgo low) o --approve.";
    return run;
  }
  if (!gateAllows(risk, options)) {
    run.status = "rejected";
    run.output = `Gate: riesgo ${risk} requiere --approve`;
    return run;
  }
  const child = spawn("opencode", args, { cwd: options.cwd, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout.on("data", (chunk: Buffer) => {
    output += chunk.toString();
  });
  child.stderr.on("data", (chunk: Buffer) => {
    output += chunk.toString();
  });
  run.status = "running";
  const code = await new Promise<number>((resolve) => child.on("close", (value) => resolve(value ?? 1)));
  run.status = code === 0 ? "done" : "failed";
  run.output = output.slice(-20000);
  run.finishedAt = new Date().toISOString();
  return run;
};
