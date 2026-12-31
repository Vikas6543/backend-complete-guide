import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { AppError, toAppError } from '../lib/errors.ts';
import type { Endpoint, Handlers } from './contract.ts';

const MAX_BODY_BYTES = 100 * 1024;

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  // By default, leaving this loop early destroys the socket, and the client would
  // see a dropped connection instead of our error response.
  for await (const chunk of req.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new AppError('PAYLOAD_TOO_LARGE', 'Request body is too large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch (cause) {
    throw new AppError('VALIDATION', 'Request body is not valid JSON', { cause });
  }
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
}

export function createApiServer<C extends Record<string, Endpoint>>(
  contract: C,
  handlers: Handlers<C>,
  logError: (error: unknown) => void = console.error,
): Server {
  const routes = new Map(Object.entries(contract).map(([name, e]) => [`${e.method} ${e.path}`, { name, endpoint: e }]));

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    const route = routes.get(`${req.method} ${pathname}`);
    if (!route) throw new AppError('NOT_FOUND', 'No such endpoint');

    let body: unknown;
    if (route.endpoint.body) {
      const parsed = route.endpoint.body.safeParse(await readJson(req));
      if (!parsed.success) {
        const details = parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
        throw new AppError('VALIDATION', 'Request is invalid', { details });
      }
      body = parsed.data;
    }
    // The map lookup loses the link between a name and its types, so one cast is
    // needed here. The schema check above is what makes it sound.
    const handler = handlers[route.name] as (input: { body: unknown }) => Promise<unknown>;
    const result = await handler({ body });
    // Parsing the response also strips fields the contract does not mention.
    send(res, req.method === 'POST' ? 201 : 200, route.endpoint.response.parse(result));
  };

  return createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      const appError = toAppError(error);
      if (appError.status >= 500) logError(appError.cause);
      if (appError.code === 'PAYLOAD_TOO_LARGE') res.setHeader('connection', 'close');
      send(res, appError.status, {
        error: { code: appError.code, message: appError.message, details: appError.details },
      });
    });
  });
}
