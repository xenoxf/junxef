/** Lesson (conversation) domain types used across services and components. */

export interface Conversation {
  id: string;
  sessionId?: string;
  userId: string;
  worldId: string;
  title?: string;
  archived?: boolean;
  createdAt: string;
  updatedAt?: string;
  lastGoal?: string;
}

export interface ConversationListParams {
  query?: string;
  includeArchived?: boolean;
}

export interface SendMessageResult {
  runId: string;
  streamToken: string;
}

export interface ComponentSummary {
  name: string;
  title: string;
  parts: string[];
}
