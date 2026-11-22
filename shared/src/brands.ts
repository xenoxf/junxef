declare const BRAND: unique symbol;

export type Brand<T, B extends string> = T & { readonly [BRAND]: B };

export type EntityId = Brand<string, "EntityId">;
export type WorldId = Brand<string, "WorldId">;
export type ConversationId = Brand<string, "ConversationId">;
export type SessionId = Brand<string, "SessionId">;
export type RunId = Brand<string, "RunId">;
export type ComponentId = Brand<string, "ComponentId">;

export const asEntityId = (value: string): EntityId => value as EntityId;
export const asWorldId = (value: string): WorldId => value as WorldId;
export const asConversationId = (value: string): ConversationId => value as ConversationId;
export const asSessionId = (value: string): SessionId => value as SessionId;
export const asRunId = (value: string): RunId => value as RunId;
