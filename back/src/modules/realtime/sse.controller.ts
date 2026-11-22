import { Controller, Headers, Param, Sse } from "@nestjs/common";
import { Observable } from "rxjs";
import type { MessageEvent } from "@nestjs/common";
import { STREAM_PORT, type EventStreamPort } from "../../domain/ports";
import { Inject } from "@nestjs/common";
import { AgentService } from "../agent/agent.service";

@Controller()
export class SseController {
  constructor(
    private readonly service: AgentService,
    @Inject(STREAM_PORT) private readonly events: EventStreamPort,
  ) {}

  @Sse("conversations/:id/stream")
  stream(
    @Param("id") id: string,
    @Headers("last-event-id") lastEventId?: string,
  ): Observable<MessageEvent> {
    let after = lastEventId ?? "0";
    return new Observable<MessageEvent>((subscriber) => {
      let closed = false;
      const poll = async (): Promise<void> => {
        if (closed) return;
        try {
          const entries = await this.events.read(id, after);
          for (const entry of entries) {
            after = entry.id;
            subscriber.next({ id: entry.id, type: entry.event.type, data: entry.event });
          }
        } catch (error) {
          subscriber.error(error);
        }
      };
      void poll();
      const timer = setInterval(() => void poll(), 200);
      return () => {
        closed = true;
        clearInterval(timer);
      };
    });
  }
}
