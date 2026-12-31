import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';

const Subscribe = z.strictObject({ type: z.literal('subscribe'), products: z.array(z.string().max(40)).max(50) });

export interface PriceFeedOptions { allowedOrigins: readonly string[]; heartbeatMs?: number; maxBufferedBytes?: number }
interface Client { products: Set<string>; alive: boolean }

/** Live prices with the plain "ws" library: everything Socket.IO would do for you, visible. */
export class PriceFeed {
  readonly #wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 });
  readonly #clients = new Map<WebSocket, Client>();
  readonly #o: Required<PriceFeedOptions>;
  readonly #heartbeat: NodeJS.Timeout;
  readonly stats = { skipped: 0 };

  constructor(server: Server, options: PriceFeedOptions) {
    this.#o = { heartbeatMs: 30_000, maxBufferedBytes: 64 * 1024, ...options };
    server.on('upgrade', (req, socket, head) => this.#upgrade(req, socket, head));
    this.#wss.on('connection', (ws) => this.#connected(ws));
    this.#heartbeat = setInterval(() => this.#checkAlive(), this.#o.heartbeatMs);
  }

  publish(product: string, pricePaise: number): void {
    const text = JSON.stringify({ type: 'price', product, pricePaise });
    for (const [ws, client] of this.#clients) {
      if (!client.products.has(product) || ws.readyState !== WebSocket.OPEN) continue;
      // A slow phone would make this server keep all unsent data in memory.
      // A newer price will follow, so skipping one is harmless.
      if (ws.bufferedAmount > this.#o.maxBufferedBytes) { this.stats.skipped++; continue; }
      ws.send(text);
    }
  }
  close(): void {
    clearInterval(this.#heartbeat);
    for (const ws of this.#clients.keys()) ws.close(1001, 'server is stopping');
    this.#wss.close();
  }

  #upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    socket.on('error', () => socket.destroy());
    // CORS does not apply to WebSockets. Any website can open one, so check here.
    const allowed = this.#o.allowedOrigins.includes(req.headers.origin ?? '');
    if (!allowed || req.url !== '/prices') {
      socket.end(`HTTP/1.1 ${allowed ? '404 Not Found' : '403 Forbidden'}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      return;
    }
    this.#wss.handleUpgrade(req, socket, head, (ws) => this.#wss.emit('connection', ws, req));
  }
  #connected(ws: WebSocket): void {
    const client: Client = { products: new Set(), alive: true };
    this.#clients.set(ws, client);
    ws.on('pong', () => { client.alive = true; });
    ws.on('error', () => {}); // "close" follows
    ws.on('close', () => this.#clients.delete(ws));
    ws.on('message', (data, isBinary) => {
      let parsed: z.infer<typeof Subscribe>;
      try { parsed = Subscribe.parse(isBinary ? null : JSON.parse(data.toString())); } catch { ws.close(1008, 'invalid message'); return; }
      client.products = new Set(parsed.products);
      ws.send(JSON.stringify({ type: 'subscribed', count: client.products.size }));
    });
  }
  /** A phone that loses its network sends no goodbye. Without this, dead connections stay. */
  #checkAlive(): void {
    for (const [ws, client] of this.#clients) {
      if (!client.alive) { ws.terminate(); continue; }
      client.alive = false;
      ws.ping();
    }
  }
}
