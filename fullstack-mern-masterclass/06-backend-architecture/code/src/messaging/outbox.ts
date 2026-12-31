import { randomUUID } from 'node:crypto';
import type { ClientSession, Collection, Db } from 'mongodb';

export interface OutboxMessage { _id: string; type: string; payload: unknown; createdAt: Date; sentAt: Date | null; lockedUntil: Date; attempts: number }

/**
 * Transactional outbox. The message is saved in the SAME transaction as the
 * change it describes, so there is never one without the other. A relay sends
 * it afterwards, at least once. Receivers use the id to ignore repeats.
 */
export class Outbox {
  readonly #messages: Collection<OutboxMessage>;
  constructor(db: Db) { this.#messages = db.collection<OutboxMessage>('outbox'); }

  async createIndexes(): Promise<void> {
    await this.#messages.createIndex({ createdAt: 1 }, { name: 'unsent', partialFilterExpression: { sentAt: null } });
  }
  async add(type: string, payload: unknown, session: ClientSession): Promise<void> {
    await this.#messages.insertOne({ _id: randomUUID(), type, payload, createdAt: new Date(), sentAt: null, lockedUntil: new Date(0), attempts: 0 }, { session });
  }
  /** Sends what is waiting. Several relays may run at once. */
  async relay(send: (message: OutboxMessage) => Promise<void>, { leaseMs = 30_000 } = {}): Promise<number> {
    let sent = 0;
    for (;;) {
      const now = new Date();
      // Lock for a limited time. If this relay dies, another one takes over later.
      const message = await this.#messages.findOneAndUpdate(
        { sentAt: null, lockedUntil: { $lte: now } },
        { $set: { lockedUntil: new Date(now.getTime() + leaseMs) }, $inc: { attempts: 1 } },
        { sort: { createdAt: 1 }, returnDocument: 'after' },
      );
      if (!message) return sent;
      try {
        await send(message);
      } catch {
        continue; // stays locked for the lease time, then is tried again
      }
      // Dying exactly here means it is sent again. That is "at least once".
      await this.#messages.updateOne({ _id: message._id }, { $set: { sentAt: new Date() } });
      sent++;
    }
  }
}
