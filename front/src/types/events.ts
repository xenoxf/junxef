import type { RealtimeEvent } from "@junxef/shared";

export type { RealtimeEvent } from "@junxef/shared";

export interface StreamHandlers {
  onEvent: (event: RealtimeEvent, eventId: string) => void;
  onError?: (error: Error) => void;
  /** Last SSE id seen, so the stream can resume where the previous one left. */
  after?: string;
  onOpen?: () => void;
}

export type Unsubscribe = () => void;
