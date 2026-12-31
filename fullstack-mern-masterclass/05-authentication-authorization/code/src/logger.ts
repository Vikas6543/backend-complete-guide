import { AsyncLocalStorage } from 'node:async_hooks';
import { pino, type Logger } from 'pino';

export const requestContext = new AsyncLocalStorage<{ requestId: string }>();

export const createLogger = (level: string): Logger => pino({
  level,
  base: { service: 'shop-api' },
  mixin: () => ({ ...requestContext.getStore() }),
});
