export type ChatRole = "user" | "assistant";

export type ChatAttachmentKind = "image" | "text" | "file";

export interface ChatAttachment {
  id: string;
  name: string;
  kind: ChatAttachmentKind;
  mimeType: string;
  size: number;
  imageDataUrl?: string;
  text?: string;
  previewUrl?: string;
  status: "ready" | "error";
  error?: string;
}

export interface LessonRef {
  title: string;
  query: string;
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  markdown: string;
  attachments?: ChatAttachment[];
  lesson?: LessonRef | null;
  createdAt: string;
}

export type ViewMode = "chat" | "board";

export interface ChatResponse {
  markdown: string;
  lesson: LessonRef | null;
}
