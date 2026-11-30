import type { RealtimeEvent } from "@junxef/shared";

export type { RealtimeEvent } from "@junxef/shared";

export interface StreamHandlers {
  onEvent: (event: RealtimeEvent, eventId: string) => void;
  onError?: (error: Error) => void;
  after?: string;
  onOpen?: () => void;
}

export type Unsubscribe = () => void;
