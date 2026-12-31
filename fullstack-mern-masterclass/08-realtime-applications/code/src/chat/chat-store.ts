import { MongoServerError, type Collection, type MongoClient } from 'mongodb';
import type { ErrorCode, Message } from './events.ts';

export class ChatError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode) { super(code); this.code = code; }
}
interface Conversation { _id: string; members: string[]; lastSeq: number; read: Record<string, number> }
interface StoredMessage extends Omit<Message, 'sentAt'> { sentAt: Date }

const PAGE = 100;
const toMessage = ({ conversationId, seq, senderId, clientId, text, sentAt }: StoredMessage): Message =>
  ({ conversationId, seq, senderId, clientId, text, sentAt: sentAt.toISOString() });

/** The truth about conversations. Sockets only announce what is stored here. */
export class ChatStore {
  readonly #client: MongoClient;
  readonly #conversations: Collection<Conversation>;
  readonly #messages: Collection<StoredMessage>;
  constructor(client: MongoClient, database: string) {
    this.#client = client;
    this.#conversations = client.db(database).collection<Conversation>('conversations');
    this.#messages = client.db(database).collection<StoredMessage>('messages');
  }
  async createIndexes(): Promise<void> {
    await this.#conversations.createIndex({ members: 1 });
    await this.#messages.createIndex({ conversationId: 1, seq: 1 }, { unique: true });
    await this.#messages.createIndex({ conversationId: 1, senderId: 1, clientId: 1 }, { unique: true });
  }
  async create(id: string, members: readonly string[]): Promise<void> {
    await this.#conversations.insertOne({ _id: id, members: [...new Set(members)], lastSeq: 0, read: {} });
  }

  /**
   * Numbers are given out inside the transaction. Two senders conflict on the
   * conversation, so number 7 is never visible before number 6. Readers can
   * therefore ask "everything after 5" without missing one.
   */
  async addMessage(input: { conversationId: string; senderId: string; clientId: string; text: string }): Promise<{ message: Message; members: string[]; isNew: boolean }> {
    const { conversationId, senderId, clientId } = input;
    try {
      return await this.#client.withSession((session) => session.withTransaction(async () => {
        // The permission check and the write are one step.
        const conversation = await this.#conversations.findOneAndUpdate({ _id: conversationId, members: senderId }, { $inc: { lastSeq: 1 } }, { returnDocument: 'after', session });
        if (!conversation) throw new ChatError('NOT_FOUND');
        const stored: StoredMessage = { ...input, seq: conversation.lastSeq, sentAt: new Date() };
        await this.#messages.insertOne({ ...stored }, { session });
        return { message: toMessage(stored), members: conversation.members, isNew: true };
      }));
    } catch (error) {
      if (!(error instanceof MongoServerError && error.code === 11000)) throw error;
      // The client sent it again, because our answer was lost. The number was rolled back.
      const existing = await this.#messages.findOne({ conversationId, senderId, clientId });
      if (!existing) throw error;
      return { message: toMessage(existing), members: [], isNew: false };
    }
  }
  async messagesAfter(conversationId: string, userId: string, after: number): Promise<{ messages: Message[]; more: boolean }> {
    await this.membersFor(conversationId, userId);
    const found = await this.#messages.find({ conversationId, seq: { $gt: after } }).sort({ seq: 1 }).limit(PAGE + 1).toArray();
    return { messages: found.slice(0, PAGE).map(toMessage), more: found.length > PAGE };
  }
  /** Returns false if nothing changed. Reading never goes backwards. */
  async markRead(conversationId: string, userId: string, seq: number): Promise<boolean> {
    const result = await this.#conversations.updateOne({ _id: conversationId, members: userId, lastSeq: { $gte: seq } }, { $max: { [`read.${userId}`]: seq } });
    if (result.matchedCount === 0) throw new ChatError('NOT_FOUND');
    return result.modifiedCount === 1;
  }
  async membersFor(conversationId: string, userId: string): Promise<string[]> {
    const conversation = await this.#conversations.findOne({ _id: conversationId, members: userId });
    if (!conversation) throw new ChatError('NOT_FOUND'); // the same answer as for one that does not exist
    return conversation.members;
  }
  async listFor(userId: string): Promise<{ id: string; lastSeq: number; unread: number }[]> {
    const found = await this.#conversations.find({ members: userId }).toArray();
    return found.map((c) => ({ id: c._id, lastSeq: c.lastSeq, unread: c.lastSeq - (c.read[userId] ?? 0) }));
  }
  async addMember(id: string, userId: string): Promise<void> { await this.#conversations.updateOne({ _id: id }, { $addToSet: { members: userId } }); }
  async removeMember(id: string, userId: string): Promise<void> { await this.#conversations.updateOne({ _id: id }, { $pull: { members: userId } }); }
}
