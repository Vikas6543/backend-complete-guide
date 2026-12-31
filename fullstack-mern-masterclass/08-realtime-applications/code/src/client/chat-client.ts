import { io, type Socket } from 'socket.io-client';
import type { ClientToServer, Message, ServerToClient } from '../chat/events.ts';

export interface OutgoingMessage { conversationId: string; clientId: string; text: string; failed: boolean }
export interface ChatClientOptions { url: string; getToken: () => Promise<string>; onChange: () => void; timeoutMs?: number }

/**
 * The browser side, without any framework. Three rules:
 * 1. Show messages in the order of `seq`, never in the order of arrival.
 * 2. If a number is missing, or after every reconnect, ask the server.
 * 3. Keep an unsent message until the server confirms it. Resend it with the same clientId.
 */
export class ChatClient {
  readonly socket: Socket<ServerToClient, ClientToServer>;
  readonly #o: Required<ChatClientOptions>;
  readonly #messages = new Map<string, Message[]>();
  readonly #syncing = new Map<string, Promise<void>>();
  #outbox: OutgoingMessage[] = [];
  #flushing = false;

  constructor(options: ChatClientOptions) {
    this.#o = { timeoutMs: 5_000, ...options };
    this.socket = io(options.url, {
      transports: ['websocket'],
      auth: (send) => { options.getToken().then((token) => send({ token }), () => send({})); }, // asked again for each attempt
      reconnectionDelay: 500, reconnectionDelayMax: 10_000, randomizationFactor: 0.5,
      forceNew: true,
    });
    this.socket.on('connect', () => { for (const id of this.#messages.keys()) void this.#sync(id); void this.#flush(); });
    // After a disconnect BY THE SERVER, Socket.IO does not reconnect on its own.
    this.socket.on('disconnect', (reason) => { if (reason === 'io server disconnect') this.socket.connect(); });
    this.socket.on('message', (message) => this.#receive(message));
  }
  open(conversationId: string): void {
    if (this.#messages.has(conversationId)) return;
    this.#messages.set(conversationId, []);
    if (this.socket.connected) void this.#sync(conversationId);
  }
  messages(conversationId: string): readonly Message[] { return this.#messages.get(conversationId) ?? []; }
  waiting(conversationId: string): readonly OutgoingMessage[] { return this.#outbox.filter((m) => m.conversationId === conversationId); }
  /** Show it immediately, as "sending". */
  send(conversationId: string, text: string): void {
    this.#outbox.push({ conversationId, clientId: crypto.randomUUID(), text, failed: false });
    this.#o.onChange();
    void this.#flush();
  }
  close(): void { this.socket.disconnect(); }

  #receive(message: Message): void {
    const list = this.#messages.get(message.conversationId);
    if (!list) return;
    const last = list.at(-1)?.seq ?? 0;
    if (message.seq <= last) return;                                                  // known already
    if (message.seq > last + 1) { void this.#sync(message.conversationId); return; }  // something is missing
    list.push(message);
    this.#outbox = this.#outbox.filter((m) => m.clientId !== message.clientId);
    this.#o.onChange();
  }
  #sync(conversationId: string): Promise<void> {
    const running = this.#syncing.get(conversationId);
    if (running) return running;
    const work = this.#load(conversationId).catch(() => {}).finally(() => this.#syncing.delete(conversationId)); // the next event or connect tries again
    this.#syncing.set(conversationId, work);
    return work;
  }
  async #load(conversationId: string): Promise<void> {
    for (let more = true; more;) {
      const after = this.messages(conversationId).at(-1)?.seq ?? 0;
      const answer = await this.socket.timeout(this.#o.timeoutMs).emitWithAck('message:sync', { conversationId, after });
      if (!answer.ok) return;
      answer.data.messages.forEach((m: Message) => this.#receive(m));
      more = answer.data.more;
    }
  }
  /** One after another, so that the order of typing is kept. */
  async #flush(): Promise<void> {
    if (this.#flushing) return;
    this.#flushing = true;
    try {
      for (let next; this.socket.connected && (next = this.#outbox.find((m) => !m.failed));) {
        const { conversationId, clientId, text } = next;
        const answer = await this.socket.timeout(this.#o.timeoutMs).emitWithAck('message:send', { conversationId, clientId, text }).catch(() => null);
        if (answer?.ok) {
          this.#outbox = this.#outbox.filter((m) => m.clientId !== clientId);
          this.#receive(answer.data);
        } else if (answer && (answer.error === 'INVALID' || answer.error === 'NOT_FOUND')) {
          next.failed = true; // repeating cannot help. Let the user decide
          this.#o.onChange();
        } else {
          await new Promise((resolve) => setTimeout(resolve, 500)); // no answer or busy: again, with the same clientId
        }
      }
    } finally { this.#flushing = false; }
  }
}
