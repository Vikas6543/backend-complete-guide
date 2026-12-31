import type { Connection } from 'mongoose';
import type { Config } from '../config.ts';

/** One connection pool per process, shared by all requests. */
export async function connectDatabase(connection: Connection, config: Pick<Config, 'MONGODB_URI' | 'MONGODB_MAX_POOL'>): Promise<void> {
  await connection.openUri(config.MONGODB_URI, {
    maxPoolSize: config.MONGODB_MAX_POOL, // per process: multiply by your instance count
    serverSelectionTimeoutMS: 5_000,      // give up if no server is reachable
    waitQueueTimeoutMS: 2_000,            // give up waiting for a free connection
    socketTimeoutMS: 30_000,
    autoIndex: false,                     // see scripts/sync-indexes.ts
  });
}
