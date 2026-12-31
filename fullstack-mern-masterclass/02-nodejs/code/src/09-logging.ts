// npm run ex src/09-logging.ts
import { setTimeout as sleep } from 'node:timers/promises';
import { createLogger, requestContext } from './lib/logger.ts';

const logger = createLogger('info');

async function saveOrder(sku: string) { // no logger or id passed in
  await sleep(5);
  logger.info({ sku }, 'order saved');
}
await Promise.all(['req-1', 'req-2'].map((requestId) =>
  requestContext.run({ requestId }, () => saveOrder(`SKU-${requestId}`))));
logger.info({ user: { email: 'a@example.com', password: 'hunter2' } }, 'redaction');
logger.debug('not printed at info level');
