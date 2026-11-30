import { request } from "./client";
import type { ComponentSummary } from "../types/conversation";

/** Catalogue of reusable scene components exposed by the backend. */
export const componentService = {
  list: () => request<ComponentSummary[]>("/components?format=concise"),
};
