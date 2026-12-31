import type { RequestHandler } from 'express';
import type { Identity, Tokens } from '../auth.ts';
import type { NotificationFeed } from './notification-feed.ts';

export interface SseOptions { feed: NotificationFeed; tokens: Tokens; heartbeatMs?: number; onError: (error: unknown) => void }

/** Server-Sent Events: a normal HTTP answer that does not end. */
export function notificationStream({ feed, tokens, heartbeatMs = 20_000, onError }: SseOptions): RequestHandler {
  return async (req, res) => {
    let who: Identity;
    try { who = await tokens.verify(/^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1]); } catch { res.sendStatus(401); return; }

    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform', // no-transform: compression would hold events back
      'x-accel-buffering': 'no',                 // the same for NGINX
    });
    res.write('retry: 3000\n\n'); // reconnect after 3 seconds

    // The browser sends the last id by itself when it reconnects.
    const header = req.get('last-event-id');
    const lastId = header && /^\d{1,15}-\d{1,15}$/.test(header) ? header : null;

    const heartbeat = setInterval(() => res.write(': still here\n\n'), heartbeatMs); // keeps proxies from closing it
    const expiry = setTimeout(() => res.end(), who.expiresAt - Date.now());          // the client returns with a new token
    let stop = () => {};
    let closed = false;
    res.on('close', () => { closed = true; clearInterval(heartbeat); clearTimeout(expiry); stop(); });

    try {
      stop = await feed.open(who.userId, lastId, (event) => {
        if (res.writableLength > 256 * 1024) { res.destroy(); return; } // too slow: it will reconnect and continue
        if (event.type === 'reset') res.write('event: reset\ndata: {}\n\n');
        else res.write(`id: ${event.id}\nevent: notification\ndata: ${JSON.stringify(event.data)}\n\n`); // JSON has no line breaks
      }, onError);
      if (closed) stop(); // closed while we were opening
    } catch (error) { onError(error); res.destroy(); }
  };
}
