import { request } from "./client";
import type { World } from "@junxef/shared";
import type {
  Conversation,
  ConversationListParams,
  SendMessageResult,
} from "../types/conversation";

/** CRUD and messaging for lessons. */
export const conversationService = {
  list: ({ query = "", includeArchived = false }: ConversationListParams = {}) =>
    request<Conversation[]>(
      `/conversations?query=${encodeURIComponent(query)}&archived=${includeArchived}`,
    ),
  create: (title?: string) =>
    request<Conversation>("/conversations", { method: "POST", body: JSON.stringify({ title }) }),
  get: (id: string) =>
    request<{ conversation: Conversation; world: World | null }>(`/conversations/${id}`),
  send: (id: string, text: string) =>
    request<SendMessageResult>(`/conversations/${id}/messages`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  rename: (id: string, title: string) =>
    request<Conversation>(`/conversations/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }),
  setArchived: (id: string, archived: boolean) =>
    request<Conversation>(`/conversations/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ archived }),
    }),
  remove: (id: string) =>
    request<{ removed: boolean }>(`/conversations/${id}`, { method: "DELETE" }),
};
