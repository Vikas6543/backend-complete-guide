import type { Request, RequestHandler, Response } from 'express';
import type { z } from 'zod';
import { AppError } from './errors.ts';

type Schema = z.ZodType | undefined;
type Output<S> = S extends z.ZodType ? z.output<S> : undefined;

/**
 * Validates params, query and body, then calls a handler with typed values.
 * Handlers use this input and never touch req.body or req.query, so nothing
 * unvalidated can slip through. (In Express 5 req.query is also read-only.)
 */
export function route<P extends Schema = undefined, Q extends Schema = undefined, B extends Schema = undefined>(
  schemas: { params?: P; query?: Q; body?: B },
  handler: (input: { params: Output<P>; query: Output<Q>; body: Output<B> }, req: Request, res: Response) => Promise<void> | void,
): RequestHandler {
  return async (req, res) => {
    const details: Array<{ in: string; path: string; message: string }> = [];
    const check = (where: 'params' | 'query' | 'body'): unknown => {
      const schema = schemas[where];
      if (!schema) return undefined;
      const parsed = schema.safeParse(req[where]);
      if (parsed.success) return parsed.data;
      for (const issue of parsed.error.issues) {
        details.push({ in: where, path: issue.path.join('.'), message: issue.message });
      }
      return undefined;
    };
    const input = { params: check('params'), query: check('query'), body: check('body') };
    if (details.length > 0) throw new AppError('VALIDATION', 'Request is invalid', { details });
    // Sound because every present schema was parsed successfully just above.
    await handler(input as { params: Output<P>; query: Output<Q>; body: Output<B> }, req, res);
  };
}
