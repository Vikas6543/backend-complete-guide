// The mini project: config, logging, worker pool, health checks and shutdown.
// SESSION_SECRET=$(node -p "'x'.repeat(32)") npm run ex src/13-service.ts
import { loadConfig } from './lib/config.ts';
import { createLogger } from './lib/logger.ts';
import { createService } from './lib/service.ts';
import { WorkerPool } from './lib/worker-pool.ts';

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);
const pool = new WorkerPool<number, number>(new URL('./workers/primes.mjs', import.meta.url), 2, 50);
const { server, shutdown } = createService({ logger, pool });

server.listen(config.PORT, () => logger.info({ port: config.PORT }, 'listening'));
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    shutdown(config.SHUTDOWN_TIMEOUT_MS).catch((err: unknown) => {
      logger.fatal({ err }, 'shutdown failed');
      process.exitCode = 1;
    });
  });
}
