import type {
  AgentMode,
  JsonValue,
  World,
  WorldOp,
} from "@junxef/shared";
import type { CachePort } from "../../domain/ports";
import type { WorldRuntime } from "../world/world-runtime";
import type { ComponentRegistry } from "../components/component-registry";

export interface ToolContext {
  sessionId: string;
  conversationId?: string;
  worldId: string;
  runId: string;
  mode: AgentMode;
  world: World;
  ops: WorldOp[];
  runtime: WorldRuntime;
  components: ComponentRegistry;
  cache: CachePort;
}

export interface ToolExecutionResult {
  data?: Record<string, unknown>;
  warnings?: string[];
  control?: { kind: "branch" | "rewind" | "done" | "snapshot"; value?: JsonValue };
}
