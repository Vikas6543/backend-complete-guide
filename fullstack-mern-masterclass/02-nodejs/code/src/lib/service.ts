import { randomUUID } from 'node:crypto';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { Logger } from 'pino';
import { requestContext } from './logger.ts';
import type { WorkerPool } from './worker-pool.ts';

export interface Service {
  server: Server;
  /** Fail readiness, finish current requests, then release resources. */
  shutdown: (timeoutMs: number) => Promise<void>;
}
const MAX_LIMIT = 5_000_000;

export function createService(deps: { logger: Logger; pool: WorkerPool<number, number> }): Service {
  const { logger, pool } = deps;
  let stopping: Promise<void> | undefined;

  const json = (res: ServerResponse, status: number, body: unknown) => {
    // server.close() only drops connections that are idle at that moment. Without
    // this header, a busy one would linger until its keep-alive timeout.
    if (stopping) res.setHeader('connection', 'close');
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  };

  const server = createServer((req, res) => {
    // Accept a caller's id only if it is harmless to log.
    const incoming = req.headers['x-request-id'];
    const requestId = typeof incoming === 'string' && /^[\w-]{1,64}$/.test(incoming) ? incoming : randomUUID();
    res.setHeader('x-request-id', requestId);
    requestContext.run({ requestId }, () => {
      const started = performance.now();
      res.on('close', () => logger.info({
        method: req.method, path: req.url?.split('?')[0], status: res.statusCode,
        completed: res.writableFinished, ms: Math.round(performance.now() - started),
      }, 'request'));
      route(req.method ?? '', req.url ?? '/', res).catch((error: unknown) => {
        logger.error({ err: error }, 'request failed');
        if (!res.headersSent) json(res, 500, { error: { code: 'INTERNAL' } });
        else res.destroy();
      });
    });
  });

  async function route(method: string, rawUrl: string, res: ServerResponse): Promise<void> {
    const url = new URL(rawUrl, 'http://localhost');
    if (method === 'GET' && url.pathname === '/livez') return void json(res, 200, { status: 'ok' });
    if (method === 'GET' && url.pathname === '/readyz') {
      return void json(res, stopping ? 503 : 200, { status: stopping ? 'stopping' : 'ok' });
    }
    if (method === 'GET' && url.pathname === '/primes') {
      const limit = Number(url.searchParams.get('limit') ?? NaN);
      if (!Number.isInteger(limit) || limit < 0 || limit > MAX_LIMIT) {
        return void json(res, 400, { error: { code: 'VALIDATION', message: `limit must be 0 to ${MAX_LIMIT}` } });
      }
      return void json(res, 200, { limit, primes: await pool.run(limit) });
    }
    json(res, 404, { error: { code: 'NOT_FOUND' } });
  }

  const shutdown = (timeoutMs: number): Promise<void> => {
    stopping ??= (async () => {
      logger.info('shutting down');
      const force = setTimeout(() => server.closeAllConnections(), timeoutMs);
      await new Promise<void>((resolve) => server.close(() => resolve()));
      clearTimeout(force);
      await pool.close();
      logger.info('stopped');
    })();
    return stopping;
  };
  return { server, shutdown };
}
