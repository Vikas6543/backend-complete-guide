import { randomUUID } from 'node:crypto';
import { MongoServerError, type Collection, type Db } from 'mongodb';

interface Run { _id: string; owner: string; lockedUntil: Date; finishedAt: Date | null; createdAt: Date }

/**
 * Runs a job once per time slot, although every server has a timer. Before
 * working, a server writes "job + slot" into the database. The ID is unique,
 * so only one can.
 */
export class Scheduler {
  readonly #runs: Collection<Run>;
  readonly #leaseMs: number;
  constructor(db: Db, { leaseMs = 10 * 60_000 } = {}) { this.#runs = db.collection<Run>('scheduled_runs'); this.#leaseMs = leaseMs; }
  async createIndexes(): Promise<void> { await this.#runs.createIndex({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600 }); }

  /** Call this often, for example every 10 seconds. A slot missed during a deployment is caught up. */
  async runDue(name: string, everyMs: number, work: (slot: Date) => Promise<void>, now = Date.now()): Promise<'ran' | 'not needed'> {
    const slot = new Date(Math.floor(now / everyMs) * everyMs);
    const _id = `${name}@${slot.toISOString()}`;
    const owner = randomUUID();
    const lockedUntil = new Date(Date.now() + this.#leaseMs);
    try {
      await this.#runs.insertOne({ _id, owner, lockedUntil, finishedAt: null, createdAt: new Date() });
    } catch (error) {
      if (!(error instanceof MongoServerError && error.code === 11000)) throw error;
      // Someone has it. Take over only if that server seems to have died.
      const taken = await this.#runs.updateOne({ _id, finishedAt: null, lockedUntil: { $lte: new Date() } }, { $set: { owner, lockedUntil } });
      if (taken.modifiedCount === 0) return 'not needed';
    }
    try {
      await work(slot);
    } catch (error) {
      await this.#runs.updateOne({ _id, owner }, { $set: { lockedUntil: new Date() } }); // free for the next attempt
      throw error;
    }
    await this.#runs.updateOne({ _id, owner }, { $set: { finishedAt: new Date() } });
    return 'ran';
  }
}
