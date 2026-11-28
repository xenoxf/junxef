import type {
  AgentMode,
  JsonValue,
  World,
  WorldOp,
} from "@junxef/shared";
import type { CachePort } from "../../domain/ports";
import type { WorldRuntime } from "../world/world-runtime";
import type { ComponentRegistry } from "../components/component-registry";

/** Everything a tool needs to act, without depending on NestJS or the LLM. */
export interface ToolContext {
  sessionId: string;
  conversationId?: string;
  worldId: string;
  runId: string;
  mode: AgentMode;
  world: World;
  /** Operations accumulated by the current tool call, committed atomically. */
  ops: WorldOp[];
  runtime: WorldRuntime;
  components: ComponentRegistry;
  cache: CachePort;
}

export interface ToolExecutionResult {
  data?: Record<string, unknown>;
  warnings?: string[];
  /** Signals a control-flow change handled by the agent loop. */
  control?: { kind: "branch" | "rewind" | "done" | "snapshot"; value?: JsonValue };
}
