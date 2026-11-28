export type CapabilityKind = "skill" | "mcp" | "tool" | "model" | "memory";
export type Plane = "app-agent" | "dev-agent" | "both";
export type Risk = "low" | "medium" | "high";
export type TaskMode = "parallel" | "relay";

export interface Capability {
  id: string;
  kind: CapabilityKind;
  plane: Plane;
  description: string;
  source: string;
  command?: string;
  permissions?: string[];
  env?: Record<string, string>;
  url?: string;
  enabled: boolean;
}

export interface BlueprintLimits {
  maxParallel: number;
  timeoutMs?: number;
  maxTokens?: number;
}

export interface Blueprint {
  id: string;
  description: string;
  agent?: string;
  model?: string;
  capabilities: string[];
  prompt: string;
  limits: BlueprintLimits;
  risk: Risk;
}

export interface Task {
  id: string;
  goal: string;
  blueprint: string;
  owns: string[];
  dependsOn: string[];
  acceptance: string[];
  risk?: Risk;
  mode?: TaskMode;
}

export interface Handoff {
  taskId: string;
  summary: string;
  artifacts: string[];
  decisions: string[];
  openQuestions: string[];
  tests: string[];
  risks: string[];
}

export interface Run {
  id: string;
  taskId: string;
  blueprintId: string;
  sessionId: string;
  status: "planned" | "running" | "done" | "failed" | "rejected";
  risk: Risk;
  worktree?: string;
  command: string;
  startedAt: string;
  finishedAt?: string;
  output?: string;
}

export interface FoundryEvent {
  id: string;
  at: string;
  runId?: string;
  taskId?: string;
  type: "task.planned" | "task.dispatched" | "task.done" | "task.failed" | "gate.requested" | "state.saved";
  message: string;
}

export interface FoundryState {
  mission: string;
  capabilities: Capability[];
  blueprints: Blueprint[];
  tasks: Task[];
  runs: Run[];
  events: FoundryEvent[];
}

export const emptyState = (mission = "sin-mision"): FoundryState => ({
  mission,
  capabilities: [],
  blueprints: [],
  tasks: [],
  runs: [],
  events: [],
});
