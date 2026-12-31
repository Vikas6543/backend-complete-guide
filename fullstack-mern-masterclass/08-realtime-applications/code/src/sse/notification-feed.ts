import type { Redis } from 'ioredis';

export interface Notification { title: string; link: string }
export type FeedEvent = { type: 'notification'; id: string; data: Notification } | { type: 'reset' };

const KEEP = 100;
const PAGE = 50;

/**
 * Notifications for one user, in order, readable from any point. A Redis
 * stream stores them. Pub/Sub only says "look again", so a lost message is
 * repaired by the next one, or when the client reconnects.
 */
export class NotificationFeed {
  readonly #redis: Redis;
  readonly #subscriber: Redis;
  readonly #listeners = new Map<string, Set<() => void>>();

  constructor(redis: Redis, subscriber: Redis) {
    this.#redis = redis;
    this.#subscriber = subscriber;
    subscriber.on('message', (channel) => { for (const wake of this.#listeners.get(channel) ?? []) wake(); });
    subscriber.on('ready', () => { for (const set of this.#listeners.values()) for (const wake of set) wake(); }); // after a gap
  }

  async push(userId: string, notification: Notification): Promise<void> {
    const key = `feed:{${userId}}`;
    await this.#redis.multi()
      .xadd(key, 'MAXLEN', KEEP, '*', 'json', JSON.stringify(notification))
      .pexpire(key, 30 * 24 * 3600_000)
      .publish(key, '1')
      .exec();
  }

  /** Sends everything after `lastId`, then stays open. Returns a function that ends it. */
  async open(userId: string, lastId: string | null, send: (event: FeedEvent) => void, onError: (error: unknown) => void): Promise<() => void> {
    const key = `feed:{${userId}}`;
    let open = true, reading = false, again = false;
    let cursor = lastId ?? '';

    const read = async (): Promise<void> => {
      if (reading) { again = true; return; } // one reader at a time keeps the order
      reading = true;
      try {
        do {
          again = false;
          const entries = await this.#redis.xrange(key, `(${cursor}`, '+', 'COUNT', PAGE);
          for (const [id, fields] of entries) {
            if (!open) return;
            cursor = id;
            send({ type: 'notification', id, data: JSON.parse(fields[1]!) as Notification });
          }
          if (entries.length === PAGE) again = true;
        } while (again && open);
      } catch (error) { onError(error); } finally { reading = false; }
    };
    const wake = () => { if (cursor !== '') void read(); };

    // Listen FIRST, read afterwards. The other way round, something that
    // arrives in between would be missed.
    const listeners = this.#listeners.get(key) ?? new Set();
    this.#listeners.set(key, listeners.add(wake));
    const end = () => {
      open = false;
      listeners.delete(wake);
      if (listeners.size === 0 && this.#listeners.get(key) === listeners) {
        this.#listeners.delete(key);
        this.#subscriber.unsubscribe(key).catch(onError);
      }
    };
    try {
      await this.#subscriber.subscribe(key);
      const known = lastId !== null && (lastId === '0-0' || (await this.#redis.xrange(key, lastId, lastId)).length > 0);
      if (!known) {
        // A new client, or one that was away so long that its place was deleted.
        cursor = (await this.#redis.xrevrange(key, '+', '-', 'COUNT', 1))[0]?.[0] ?? '0-0';
        if (lastId !== null) send({ type: 'reset' });
      }
      await read();
    } catch (error) { end(); throw error; }
    return end;
  }
}
