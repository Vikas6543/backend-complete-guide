import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Local disk for development. Module 9 replaces it with object storage. */
export interface ImageStore { save(data: Buffer): Promise<string | null> }

/** Look at the bytes. File names and Content-Type are chosen by the client. */
export function detectImage(data: Buffer): 'png' | 'jpg' | 'webp' | null {
  if (data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  if (data.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'jpg';
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

export const createDiskImageStore = (dir: string): ImageStore => ({
  async save(data) {
    const extension = detectImage(data);
    if (!extension) return null;
    const name = `${randomUUID()}.${extension}`; // never the client's file name
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, name), data, { flag: 'wx' });
    return `/images/${name}`;
  },
});
