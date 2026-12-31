import { createServer, type RequestListener, type Server as HttpServer } from 'node:http';
import { createAdapter } from '@socket.io/redis-adapter';
import type { Redis } from 'ioredis';
import { Server, type Socket } from 'socket.io';
import type { z } from 'zod';
import type { Identity, Tokens } from '../auth.ts';
import { ChatError, type ChatStore } from './chat-store.ts';
import { PresenceInput, ReadInput, SendInput, SyncInput, TypingInput, type Answer, type ClientToServer, type Message, type ServerToClient } from './events.ts';
import { Presence, type PresenceOptions } from './presence.ts';

type NoEvents = Record<string, never>;
type ChatSocket = Socket<ClientToServer, ServerToClient, NoEvents, Identity>;

export interface ChatServerOptions {
  store: ChatStore; tokens: Tokens;
  redis: Redis; subscriber: Redis;
  allowedOrigins: readonly string[];
  presence?: PresenceOptions & { renewMs?: number; sweepMs?: number };
  /** For members without a connection: create a push or email job (Module 7). */
  onOfflineMessage: (userId: string, message: Message) => Promise<void>;
  onError: (error: unknown) => void;
  http?: RequestListener;
}
const userRoom = (id: string) => `user:${id}`;
const conversationRoom = (id: string) => `conversation:${id}`;

/** A small token bucket per connection. It protects this process, so memory is enough. */
function limiter(burst: number, perSecond: number): () => boolean {
  let tokens = burst, at = Date.now();
  return () => {
    const now = Date.now();
    tokens = Math.min(burst, tokens + ((now - at) / 1000) * perSecond);
    at = now;
    if (tokens < 1) return false;
    tokens--;
    return true;
  };
}

export class ChatServer {
  readonly http: HttpServer;
  readonly #io: Server<ClientToServer, ServerToClient, NoEvents, Identity>;
  readonly #o: ChatServerOptions;
  readonly #presence: Presence;
  readonly #timers: NodeJS.Timeout[];
  readonly #background = new Set<Promise<unknown>>();

  constructor(options: ChatServerOptions) {
    this.#o = options;
    this.#presence = new Presence(options.redis, options.presence ?? { prefix: 'presence' });
    this.http = createServer(options.http);
    this.#io = new Server(this.http, {
      transports: ['websocket'], // no long polling, so the load balancer needs no sticky sessions
      maxHttpBufferSize: 16 * 1024,
      serveClient: false,
      adapter: createAdapter(options.redis, options.subscriber, { key: 'chat' }),
      // Browsers always send Origin. Other programs can fake it, but they do not carry a user's cookies.
      allowRequest: (req, done) => done(null, req.headers.origin === undefined || options.allowedOrigins.includes(req.headers.origin)),
    });
    this.#io.use((socket, next) => {
      options.tokens.verify(socket.handshake.auth['token']).then(
        (identity) => { socket.data = identity; next(); },
        () => next(new Error('UNAUTHENTICATED')),
      );
    });
    this.#io.on('connection', (socket) => this.#connected(socket));

    const { renewMs = 20_000, sweepMs = 1_000 } = options.presence ?? {};
    this.#timers = [
      setInterval(() => { for (const s of this.#io.of('/').sockets.values()) this.#run(this.#presence.alive(s.data.userId, s.id)); }, renewMs),
      setInterval(() => this.#run(this.#announceOffline()), sweepMs),
    ];
  }

  // ---- called by the rest of the application, on any server
  async addMember(conversationId: string, userId: string): Promise<void> {
    await this.#o.store.addMember(conversationId, userId);
    this.#io.in(userRoom(userId)).socketsJoin(conversationRoom(conversationId));
    this.#io.to(userRoom(userId)).emit('conversation:added', { conversationId });
  }
  async removeMember(conversationId: string, userId: string): Promise<void> {
    await this.#o.store.removeMember(conversationId, userId); // first the truth, then the sockets
    this.#io.in(userRoom(userId)).socketsLeave(conversationRoom(conversationId));
    this.#io.to(userRoom(userId)).emit('conversation:removed', { conversationId });
  }
  /** After "log out everywhere" or a ban. */
  disconnectUser(userId: string): void { this.#io.in(userRoom(userId)).disconnectSockets(true); }

  async close(): Promise<void> {
    this.#timers.forEach(clearInterval);
    await this.#io.close(); // clients reconnect to another server after a random delay
    await Promise.all(this.#background);
  }

  // ---- one connection
  #connected(socket: ChatSocket): void {
    const { userId, expiresAt } = socket.data;
    const { store } = this.#o;
    const mayWrite = limiter(10, 2);
    const mayRead = limiter(30, 10);
    const mayType = limiter(5, 2);

    const joined = this.#joinRooms(socket);
    this.#run(joined.catch((error) => { socket.disconnect(true); throw error; })); // the client tries again

    // No "await" before this point: the client may send as soon as it is connected.
    socket.on('message:send', this.#handler(SendInput, mayWrite, async (input) => {
      const { message, members, isNew } = await store.addMessage({ ...input, senderId: userId });
      if (isNew) {
        this.#io.to(conversationRoom(message.conversationId)).emit('message', message); // also to the sender's other devices
        this.#run(this.#tellOffline(message, members));
      }
      return message;
    }));
    socket.on('message:sync', this.#handler(SyncInput, mayRead, async (input) => {
      await joined; // otherwise a message sent between this answer and joining would be missed
      return store.messagesAfter(input.conversationId, userId, input.after);
    }));
    socket.on('message:read', this.#handler(ReadInput, mayRead, async ({ conversationId, seq }) => {
      if (await store.markRead(conversationId, userId, seq)) this.#io.to(conversationRoom(conversationId)).emit('read', { conversationId, userId, seq });
      return null;
    }));
    socket.on('presence:get', this.#handler(PresenceInput, mayRead, async ({ conversationId }) =>
      ({ online: await this.#presence.whoIsOnline(await store.membersFor(conversationId, userId)) })));
    socket.on('typing', (raw) => {
      const input = TypingInput.safeParse(raw);
      if (!input.success || !mayType()) return; // unimportant, so no answer
      const room = conversationRoom(input.data.conversationId);
      // volatile: drop it if the receiver is not ready. Late typing news is wrong news.
      if (socket.rooms.has(room)) socket.volatile.to(room).emit('typing', { ...input.data, userId });
    });

    // A connection must not outlive the permission it was opened with.
    const expiry = setTimeout(() => socket.disconnect(true), Math.min(expiresAt - Date.now(), 2 ** 31 - 1));
    socket.on('disconnect', () => { clearTimeout(expiry); this.#run(this.#presence.disconnected(userId, socket.id)); });
  }

  async #joinRooms(socket: ChatSocket): Promise<void> {
    const { userId } = socket.data;
    await socket.join(userRoom(userId));
    const before = await this.#o.store.listFor(userId);
    await socket.join(before.map((c) => conversationRoom(c.id)));
    // Someone may have been removed between the two lines above. Look again.
    const now = new Set((await this.#o.store.listFor(userId)).map((c) => c.id));
    for (const { id } of before) if (!now.has(id)) await socket.leave(conversationRoom(id));

    if (!socket.connected) return;
    if (await this.#presence.alive(userId, socket.id)) await this.#announce(userId, true);
    if (!socket.connected) await this.#presence.disconnected(userId, socket.id); // left while we were busy
  }
  async #announceOffline(): Promise<void> { for (const userId of await this.#presence.sweep()) await this.#announce(userId, false); }
  /** Only people who share a conversation may know. */
  async #announce(userId: string, online: boolean): Promise<void> {
    const rooms = (await this.#o.store.listFor(userId)).map((c) => conversationRoom(c.id));
    if (rooms.length > 0) this.#io.to(rooms).except(userRoom(userId)).emit('presence', { userId, online });
  }
  async #tellOffline(message: Message, members: readonly string[]): Promise<void> {
    const others = members.filter((m) => m !== message.senderId);
    const online = new Set(await this.#presence.whoIsOnline(others));
    await Promise.all(others.filter((m) => !online.has(m)).map((m) => this.#o.onOfflineMessage(m, message)));
  }

  /** Every event is untrusted input, like the body of an HTTP request. */
  #handler<S extends z.ZodType, R>(schema: S, allowed: () => boolean, work: (input: z.output<S>) => Promise<R>) {
    return async (raw: unknown, ack: unknown): Promise<void> => {
      const answer = (a: Answer<R>) => { if (typeof ack === 'function') (ack as (a: Answer<R>) => void)(a); }; // strangers may send anything
      if (!allowed()) return answer({ ok: false, error: 'RATE_LIMITED' });
      const input = schema.safeParse(raw);
      if (!input.success) return answer({ ok: false, error: 'INVALID' });
      try {
        answer({ ok: true, data: await work(input.data) });
      } catch (error) {
        if (error instanceof ChatError) return answer({ ok: false, error: error.code });
        this.#o.onError(error); // an error that leaves this function would stop the process
        answer({ ok: false, error: 'INTERNAL' });
      }
    };
  }
  #run(work: Promise<unknown>): void {
    const tracked = work.catch(this.#o.onError).finally(() => this.#background.delete(tracked));
    this.#background.add(tracked);
  }
}
