import { Redis } from 'ioredis';

export type OnRedisError = (error: Error) => void;

/**
 * For work inside a request. If Redis is unavailable, commands fail quickly
 * instead of waiting, so the caller can continue without it.
 */
export async function connectForRequests(url: string, onError: OnRedisError): Promise<Redis> {
  const redis = new Redis(url, {
    lazyConnect: true,
    connectTimeout: 2_000,
    commandTimeout: 250,       // slower than this is useless for a cache
    maxRetriesPerRequest: 0,
    enableOfflineQueue: false, // do not collect commands while disconnected
    retryStrategy: (attempt) => Math.min(attempt * 100, 2_000), // reconnect forever
  });
  redis.on('error', onError); // without a listener, errors are only printed
  await redis.connect();
  return redis;
}

/** For BullMQ workers and Pub/Sub, which wait for a long time on purpose. */
export function connectForWaiting(url: string, onError: OnRedisError): Redis {
  const redis = new Redis(url, { maxRetriesPerRequest: null });
  redis.on('error', onError);
  return redis;
}
