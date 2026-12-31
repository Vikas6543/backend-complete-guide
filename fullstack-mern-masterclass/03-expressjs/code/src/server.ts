import { createServer } from 'node:http';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createLogger } from './logger.ts';
import { InMemoryProductRepository } from './products/product.repository.ts';

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);
let stopping = false;
const app = createApp({ config, logger, products: new InMemoryProductRepository(), isStopping: () => stopping });

const server = createServer(app);
server.listen(config.PORT, () => logger.info({ port: config.PORT }, 'listening'));
server.on('error', (err) => { logger.fatal({ err }, 'server failed'); process.exitCode = 1; });

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, 'shutting down');
    setTimeout(() => server.closeAllConnections(), 10_000).unref();
    server.close(() => logger.info('stopped'));
  });
}
