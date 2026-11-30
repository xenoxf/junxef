import { BadRequestException, Body, Controller, ForbiddenException, Param, Post, Req } from "@nestjs/common";
import { z } from "zod";
import type { AuthenticatedRequest } from "../auth/auth.guard";
import { imageDataUrlSchema } from "../security/image-data-url";
import { AgentService } from "./agent.service";
import { ChatService, type ChatResponse } from "./chat.service";

const MAX_TEXT_LENGTH = 20_000;
const MAX_IMAGES_PER_MESSAGE = 8;

const chatSchema = z.object({
  text: z.string().trim().min(1).max(MAX_TEXT_LENGTH),
  imageDataUrls: z.array(imageDataUrlSchema).max(MAX_IMAGES_PER_MESSAGE).optional(),
  imageDataUrl: imageDataUrlSchema.optional(),
}).strict();

@Controller()
export class ChatController {
  constructor(
    private readonly chatService: ChatService,
    private readonly agentService: AgentService,
  ) {}

  @Post("conversations/:id/chat")
  async chat(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ): Promise<ChatResponse> {
    const parsed = chatSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((issue) => issue.message).join("; "));
    await this.assertOwnership(id, request);
    const imageDataUrls = [
      ...(parsed.data.imageDataUrl ? [parsed.data.imageDataUrl] : []),
      ...(parsed.data.imageDataUrls ?? []),
    ];
    const history = await this.agentService.loadHistory(id);
    return this.chatService.chat({
      conversationId: id,
      text: parsed.data.text,
      imageDataUrls,
      history,
    });
  }

  private async assertOwnership(id: string, request: AuthenticatedRequest): Promise<void> {
    const conversation = await this.agentService.get(id);
    if (conversation.userId !== request.authOwnerId) {
      throw new ForbiddenException("No tienes acceso a esa conversación");
    }
  }
}
