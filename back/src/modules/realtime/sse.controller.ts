import { Controller, ForbiddenException, Headers, Inject, NotFoundException, Param, Query, Req, Sse } from "@nestjs/common";
import type { MessageEvent } from "@nestjs/common";
import { Observable } from "rxjs";
import { CACHE_PORT, STREAM_PORT, type CachePort, type EventStreamPort } from "../../domain/ports";
import type { AuthenticatedRequest } from "../auth/auth.guard";

@Controller()
export class SseController {
  constructor(
    @Inject(STREAM_PORT) private readonly events: EventStreamPort,
    @Inject(CACHE_PORT) private readonly cache: CachePort,
  ) {}

  @Sse("conversations/:id/stream")
  async stream(
    @Param("id") id: string,
    @Req() request: AuthenticatedRequest,
    @Headers("last-event-id") lastEventId?: string,
    @Query("after") afterQuery?: string,
  ): Promise<Observable<MessageEvent>> {
    const raw = await this.cache.get(`conversation:${id}`);
    if (!raw) throw new NotFoundException("Conversación no encontrada");
    try {
      const conversation = JSON.parse(raw) as { userId: string };
      if (conversation.userId !== request.authOwnerId) {
        throw new ForbiddenException("No tienes acceso a esa conversación");
      }
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      throw new NotFoundException("Conversación no encontrada");
    }

    // EventSource cannot set Last-Event-ID manually, so the client also passes
    // the cursor as a query parameter when it reconnects.
    let after = lastEventId ?? afterQuery ?? "0";
    return new Observable<MessageEvent>((subscriber) => {
      let closed = false;
      let polling = false;
      const poll = async (): Promise<void> => {
        if (closed || polling) return;
        polling = true;
        try {
          const entries = await this.events.read(id, after);
          for (const entry of entries) {
            after = entry.id;
            subscriber.next({ id: entry.id, type: entry.event.type, data: entry.event });
          }
        } catch (error) {
          // Transient read failures retry on the next tick instead of killing the stream.
          console.error(`[junxef] sse read ${id}`, error);
        } finally {
          polling = false;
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
