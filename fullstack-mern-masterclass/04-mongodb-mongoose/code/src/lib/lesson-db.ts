import { randomUUID } from 'node:crypto';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { type Connection } from 'mongoose';

export interface Lesson { db: Connection; /** Names of the commands sent so far. */ commands: string[] }

/**
 * Runs a lesson in its own temporary database. Set MONGODB_URI to use your own
 * server; only the randomly named database created here is dropped afterwards.
 */
export async function lesson(run: (lesson: Lesson) => Promise<void>, options: { maxPoolSize?: number } = {}): Promise<void> {
  const memory = process.env['MONGODB_URI'] ? undefined : await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const db = mongoose.createConnection(process.env['MONGODB_URI'] ?? memory!.getUri(), {
    dbName: `lesson_${randomUUID().slice(0, 8)}`, monitorCommands: true, ...options,
  });
  const commands: string[] = [];
  try {
    await db.asPromise();
    db.getClient().on('commandStarted', (event) => { commands.push(event.commandName); });
    await run({ db, commands });
    await db.dropDatabase();
  } finally {
    await db.close();
    await memory?.stop();
  }
}
