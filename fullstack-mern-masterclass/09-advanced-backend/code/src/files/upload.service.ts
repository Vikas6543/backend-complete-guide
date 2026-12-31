import { randomUUID } from 'node:crypto';
import type { Collection, Db } from 'mongodb';
import type { ObjectStore } from './s3.ts';

const TYPES = {
  'image/png': { extension: 'png', check: (b: Buffer) => b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) },
  'image/jpeg': { extension: 'jpg', check: (b: Buffer) => b.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) },
  'application/pdf': { extension: 'pdf', check: (b: Buffer) => b.toString('latin1', 0, 5) === '%PDF-' },
} as const;
export type FileType = keyof typeof TYPES;
export const FILE_TYPES = Object.keys(TYPES) as [FileType, ...FileType[]];
export const MAX_BYTES = 10 * 1024 * 1024;

interface Upload { _id: string; userId: string; key: string; type: FileType; size: number; status: 'pending' | 'ready'; createdAt: Date }
export class UploadError extends Error {
  readonly code: 'NOT_FOUND' | 'NOT_UPLOADED' | 'REJECTED' | 'TOO_MANY';
  constructor(code: UploadError['code']) { super(code); this.code = code; }
}

/** The file goes from the browser directly to storage. Our server only gives permission, and checks afterwards. */
export class UploadService {
  readonly #uploads: Collection<Upload>;
  readonly #store: ObjectStore;
  constructor(db: Db, store: ObjectStore) { this.#uploads = db.collection<Upload>('uploads'); this.#store = store; }
  async createIndexes(): Promise<void> { await this.#uploads.createIndex({ status: 1, createdAt: 1 }); await this.#uploads.createIndex({ userId: 1, status: 1 }); }

  async begin(userId: string, type: FileType, size: number) {
    if (size < 1 || size > MAX_BYTES) throw new UploadError('REJECTED');
    if (await this.#uploads.countDocuments({ userId, status: 'pending' }) >= 20) throw new UploadError('TOO_MANY');
    const _id = randomUUID();
    const key = `uploads/${userId}/${_id}.${TYPES[type].extension}`; // the client's file name is never used
    await this.#uploads.insertOne({ _id, userId, key, type, size, status: 'pending', createdAt: new Date() });
    return { id: _id, url: this.#store.uploadUrl(key, type, size), headers: { 'content-type': type } };
  }
  async finish(userId: string, id: string): Promise<{ id: string; url: string }> {
    const upload = await this.#uploads.findOne({ _id: id, userId });
    if (!upload) throw new UploadError('NOT_FOUND');
    if (upload.status === 'pending') {
      const size = await this.#store.size(upload.key);
      if (size === null) throw new UploadError('NOT_UPLOADED');
      if (size !== upload.size || !TYPES[upload.type].check(await this.#store.start(upload.key, 16))) {
        await this.#store.delete(upload.key);
        await this.#uploads.deleteOne({ _id: id });
        throw new UploadError('REJECTED');
      }
      await this.#uploads.updateOne({ _id: id }, { $set: { status: 'ready' } });
    }
    return { id, url: this.#store.downloadUrl(upload.key) };
  }
  /** Scheduled: people close the tab in the middle. */
  async removeAbandoned(olderThanMs = 24 * 3600_000): Promise<number> {
    const old = await this.#uploads.find({ status: 'pending', createdAt: { $lte: new Date(Date.now() - olderThanMs) } }).limit(500).toArray();
    for (const upload of old) { // the file first: if we stop here, the record is still there for the next run
      await this.#store.delete(upload.key);
      await this.#uploads.deleteOne({ _id: upload._id, status: 'pending' });
    }
    return old.length;
  }
}
