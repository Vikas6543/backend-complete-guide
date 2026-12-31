import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import type { Logger } from 'pino';
import { requestContext } from '../logger.ts';

/** Gives every request an id, and logs one line when it ends. */
export const requestLogger = (logger: Logger): RequestHandler => (req, res, next) => {
  const incoming = req.get('x-request-id');
  const requestId = incoming && /^[\w-]{1,64}$/.test(incoming) ? incoming : randomUUID();
  res.set('x-request-id', requestId);
  const started = performance.now();
  requestContext.run({ requestId }, () => {
    res.on('close', () => {
      const status = res.statusCode;
      logger[status >= 500 ? 'error' : 'info']({
        method: req.method,
        // The pattern (/products/:id), not the URL: few distinct values, and no personal data.
        route: req.route ? `${req.baseUrl}${String(req.route.path)}` : 'unmatched',
        status,
        ms: Math.round(performance.now() - started),
        aborted: !res.writableFinished,
      }, 'request');
    });
    next();
  });
};
