import { request } from "./client";
import type { ChatResponse } from "../types/chat";

export interface ChatSendPayload {
  text: string;
  imageDataUrls?: string[];
}

export const chatService = {
  send: (conversationId: string, payload: ChatSendPayload) =>
    request<ChatResponse>(`/conversations/${conversationId}/chat`, {
      method: "POST",
      body: JSON.stringify({
        text: payload.text,
        ...(payload.imageDataUrls && payload.imageDataUrls.length > 0
          ? { imageDataUrls: payload.imageDataUrls }
          : {}),
      }),
    }),
};
