import { request } from "./client";
import type { ComponentSummary } from "../types/conversation";

export const componentService = {
  list: () => request<ComponentSummary[]>("/components?format=concise"),
};
