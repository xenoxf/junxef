import type { MutableRefObject } from "react";

/**
 * Small indirection shared by the stage, run and lesson-action hooks. It avoids
 * circular hook dependencies while letting each hook keep a single concern.
 */
export interface AppBridge {
  onStageTick: (timeMs: number, playing: boolean) => void;
  teardownRun: () => void;
  clearDeltas: () => void;
  retryRun: () => void;
  ensureConversation: () => Promise<string>;
  fetchWorld: (conversationId: string) => Promise<void>;
  startNewLesson: () => void;
  logout: () => void;
}

export type AppBridgeRef = MutableRefObject<AppBridge>;

export function createAppBridge(): AppBridge {
  return {
    onStageTick: () => undefined,
    teardownRun: () => undefined,
    clearDeltas: () => undefined,
    retryRun: () => undefined,
    ensureConversation: async () => {
      throw new Error("La aplicación todavía no está lista");
    },
    fetchWorld: async () => undefined,
    startNewLesson: () => undefined,
    logout: () => undefined,
  };
}
