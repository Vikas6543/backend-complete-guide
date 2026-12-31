import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { createApp } from './app.ts';
import { createConsoleMailer } from './auth/mailer.ts';
import { loadConfig } from './config.ts';
import { connectDatabase } from './lib/db.ts';
import { createLogger } from './logger.ts';

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);
// The console mailer prints codes and reset links, so it must never reach production.
if (config.NODE_ENV === 'production') throw new Error('Configure a real mailer before production (Module 9)');
let stopping = false;
const db = mongoose.connection;
const app = createApp({
  config, logger, db,
  mailer: createConsoleMailer(logger),
  isStopping: () => stopping,
});
await connectDatabase(db, config); // fail the deploy if the database is unreachable
logger.info('database connected');

const server = createServer(app);
server.listen(config.PORT, () => logger.info({ port: config.PORT }, 'listening'));
server.on('error', (err) => { logger.fatal({ err }, 'server failed'); process.exitCode = 1; });

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, 'shutting down');
    setTimeout(() => server.closeAllConnections(), 10_000).unref();
    // The database goes last, because requests in progress still need it.
    server.close(() => {
      db.close().then(() => logger.info('stopped'), (err: unknown) => logger.error({ err }, 'database close failed'));
    });
  });
}
