import { z } from 'zod';

const conversationId = z.string().regex(/^[\w-]{1,40}$/);
export const SendInput = z.strictObject({ conversationId, clientId: z.uuid(), text: z.string().trim().min(1).max(2_000) });
export const SyncInput = z.strictObject({ conversationId, after: z.int().min(0) });
export const ReadInput = z.strictObject({ conversationId, seq: z.int().min(1) });
export const TypingInput = z.strictObject({ conversationId, active: z.boolean() });
export const PresenceInput = z.strictObject({ conversationId });

export interface Message { conversationId: string; seq: number; senderId: string; clientId: string; text: string; sentAt: string }
export type ErrorCode = 'INVALID' | 'NOT_FOUND' | 'RATE_LIMITED' | 'INTERNAL';
export type Answer<T> = { ok: true; data: T } | { ok: false; error: ErrorCode };
type Ack<T> = (answer: Answer<T>) => void;

export interface ClientToServer {
  'message:send': (input: z.input<typeof SendInput>, ack: Ack<Message>) => void;
  'message:sync': (input: z.input<typeof SyncInput>, ack: Ack<{ messages: Message[]; more: boolean }>) => void;
  'message:read': (input: z.input<typeof ReadInput>, ack: Ack<null>) => void;
  'presence:get': (input: z.input<typeof PresenceInput>, ack: Ack<{ online: string[] }>) => void;
  typing: (input: z.input<typeof TypingInput>) => void;
}
export interface ServerToClient {
  message: (message: Message) => void;
  read: (event: { conversationId: string; userId: string; seq: number }) => void;
  typing: (event: { conversationId: string; userId: string; active: boolean }) => void;
  presence: (event: { userId: string; online: boolean }) => void;
  'conversation:added': (event: { conversationId: string }) => void;
  'conversation:removed': (event: { conversationId: string }) => void;
}
